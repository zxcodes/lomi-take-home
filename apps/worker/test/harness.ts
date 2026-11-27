import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import { createPostgresClient } from "@doc-review/database/client";
import { createDocument } from "@doc-review/database/uploads";
import type { ModelFieldOutput } from "@doc-review/extraction/model-output";
import type { ExtractionPrompt } from "@doc-review/extraction/prompt";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { Redis } from "ioredis";
import { z } from "zod";

import type { ExtractionDeps, ExtractionTiming } from "../src/extract.ts";
import type { Log } from "../src/log.ts";
import type { CallModel } from "../src/model.ts";

// Core tests run against the compose Postgres and Redis, isolated from the app's data: each
// test file gets a throwaway database with the migration applied and its own BullMQ prefix.
// Missing infrastructure throws here, which fails the file; nothing is skipped.

const Environment = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/u }),
  REDIS_URL: z.url({ protocol: /^rediss?$/u }),
});

function environment() {
  const parsed = Environment.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `Core tests need the compose Postgres and Redis (set DATABASE_URL and REDIS_URL, see .env.example):\n${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

export type Sql = ReturnType<typeof createPostgresClient>;

const ROOT = new URL("../../../", import.meta.url);
const FIXTURES = new URL("fixtures/", ROOT);

async function migrationUp(): Promise<string> {
  const directory = new URL("db/migrations/", ROOT);
  const files = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
  const sections = await Promise.all(
    files.map(async (name) => {
      const source = await readFile(new URL(name, directory), "utf8");
      const up = source.split("-- migrate:down")[0];
      if (up === undefined || !up.includes("-- migrate:up")) {
        throw new Error(`${name} has no migrate:up section`);
      }
      return up;
    }),
  );
  return sections.join("\n");
}

export type TestDatabase = { readonly sql: Sql; drop(): Promise<void> };

export async function createTestDatabase(): Promise<TestDatabase> {
  const { DATABASE_URL } = environment();
  const admin = createPostgresClient(DATABASE_URL);
  const name = `doc_review_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  await admin.unsafe(`create database ${name}`);
  const url = new URL(DATABASE_URL);
  url.pathname = `/${name}`;
  const sql = createPostgresClient(url.toString());
  await sql.unsafe(await migrationUp());
  return {
    sql,
    async drop() {
      await sql.end({ timeout: 5 });
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}

export type TestRedis = {
  readonly connection: Redis;
  readonly prefix: string;
  /** FLUSHALL for this test's keys only: deletes everything under its prefix. */
  flush(): Promise<number>;
  close(): Promise<void>;
};

export async function createTestRedis(): Promise<TestRedis> {
  const { REDIS_URL } = environment();
  const connection = new Redis(REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });
  await connection.connect();
  const prefix = `doc-review-test-${randomUUID()}`;
  const keys = async () => {
    const found: string[] = [];
    let cursor = "0";
    do {
      const [next, batch] = await connection.scan(cursor, "MATCH", `${prefix}:*`, "COUNT", 500);
      cursor = next;
      found.push(...batch);
    } while (cursor !== "0");
    return found;
  };
  return {
    connection,
    prefix,
    async flush() {
      const found = await keys();
      if (found.length > 0) await connection.del(...found);
      return found.length;
    },
    async close() {
      const found = await keys();
      if (found.length > 0) await connection.del(...found);
      connection.disconnect();
    },
  };
}

/** Short enough for tests to watch leases lapse; the shape is the production one. */
export const TEST_TIMING: ExtractionTiming = {
  leaseMs: 1_500,
  renewMs: 400,
  modelTimeoutMs: 10_000,
};

export function testDeps(
  sql: Sql,
  callModel: CallModel,
  timing: ExtractionTiming = TEST_TIMING,
): ExtractionDeps {
  return { sql, callModel, modelId: "test/fake-model", timing, log: quietLog };
}

// The worker's log lines would bury the test report; outcomes are asserted from Postgres.
const quietLog: Log = () => {};

export async function readFixturePdf(path: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(new URL(path, FIXTURES)));
}

export async function seedInvoice(sql: Sql, id = `doc-invoice-${randomUUID()}`) {
  const created = await createDocument(sql, {
    id,
    type: "invoice",
    title: "Invoice — Meridian Office Supplies",
    fileName: "invoice-001.pdf",
    pdf: await readFixturePdf("documents/invoice-001.pdf"),
  });
  if (created === null) throw new Error(`Document ${id} already exists`);
  return { documentId: id, ...created };
}

function answer(field: string, value: string, quote: string): ModelFieldOutput {
  return { field, value, quote, reason: null };
}

// Faked model answers, the same as packages/extraction's carry-over test. Every quote is a
// passage of that version's parsed text; v2 changes the due date and the total.
export const INVOICE_V1_ANSWERS: readonly ModelFieldOutput[] = [
  answer("invoice_number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
  answer("issue_date", "2025-09-14", "Issue Date: 2025-09-14"),
  answer("due_date", "2025-10-14", "Due Date: 2025-10-14"),
  answer("vendor_name", "Meridian Office Supplies LLC", "MERIDIAN OFFICE SUPPLIES LLC"),
  answer("total_amount", "$5,230.29", "Total Due: $5,230.29"),
];
const INVOICE_V2_ANSWERS: readonly ModelFieldOutput[] = [
  answer("invoice_number", "INV-2025-0847", "INV-2025-0847"),
  answer("issue_date", "2025-09-14", "Issue Date: 2025-09-14"),
  answer("due_date", "2025-11-13", "Due Date: 2025-11-13"),
  answer("vendor_name", "Meridian Office Supplies LLC", "MERIDIAN OFFICE SUPPLIES LLC"),
  answer("total_amount", "$6,126.45", "Total Due: $6,126.45"),
];

/** The fake reads which invoice it was given from the prompt, as a model would. */
export function invoiceAnswers(prompt: ExtractionPrompt): readonly ModelFieldOutput[] {
  if (prompt.user.includes("Due Date: 2025-11-13")) return INVOICE_V2_ANSWERS;
  if (prompt.user.includes("Invoice Number: INV-2025-0847")) return INVOICE_V1_ANSWERS;
  // Other documents: a complete answer that finds nothing, so every field is a gap. Fields of
  // other document types are ignored by validation.
  return Object.values(EXPECTED_FIELDS)
    .flat()
    .map((expected) => ({
      field: expected.field,
      value: null,
      quote: null,
      reason: "Not stated in the document.",
    }));
}

/** A fake model that answers from `answers` as JSON text, the way the real call returns. */
export function fakeModel(
  answers: (prompt: ExtractionPrompt) => readonly ModelFieldOutput[] = invoiceAnswers,
): CallModel {
  return async (prompt) => JSON.stringify({ fields: answers(prompt) });
}

/** A fake that waits for `release` (or its abort signal) before answering. */
export function heldModel(answers = invoiceAnswers) {
  const released = Promise.withResolvers<void>();
  const called = Promise.withResolvers<void>();
  const callModel: CallModel = async (prompt, signal) => {
    called.resolve();
    await new Promise<void>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      void released.promise.then(resolve);
    });
    return JSON.stringify({ fields: answers(prompt) });
  };
  return { callModel, release: () => released.resolve(), called: called.promise };
}

export async function waitFor(check: () => Promise<boolean>, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Condition not met within ${timeoutMs}ms`);
    await sleep(100);
  }
}

export async function versionRow(sql: Sql, versionId: string) {
  const [row] = await sql<
    { status: string; failure_reason: string | null; carried_from_version_id: string | null }[]
  >`select status, failure_reason, carried_from_version_id from document_versions where id = ${versionId}`;
  if (row === undefined) throw new Error(`No version ${versionId}`);
  return row;
}

type ValueRow = {
  id: string;
  field: string;
  value: string | null;
  quote: string | null;
  gap_reason: string | null;
  rejected_quote: string | null;
  previous_value_id: string | null;
};

export async function valueRows(sql: Sql, versionId: string): Promise<ValueRow[]> {
  const rows = await sql<ValueRow[]>`
    select id, field, value, quote, gap_reason, rejected_quote, previous_value_id
    from extracted_values where version_id = ${versionId} order by field`;
  return [...rows];
}

type AttemptRow = {
  attempt_no: number;
  state: string;
  model: string | null;
  prompt: string | null;
  raw_response: string | null;
  error: string | null;
};

export async function attemptRows(sql: Sql, versionId: string): Promise<AttemptRow[]> {
  const rows = await sql<AttemptRow[]>`
    select attempt_no, state, model, prompt, raw_response, error
    from extraction_attempts where version_id = ${versionId} order by attempt_no`;
  return [...rows];
}

/** What a crashed worker leaves: its lease runs out without a renewal. */
export async function lapseLeases(sql: Sql, versionId: string) {
  await sql`update extraction_attempts set lease_expires_at = now() - interval '1 second'
            where version_id = ${versionId} and state = 'running'`;
}
