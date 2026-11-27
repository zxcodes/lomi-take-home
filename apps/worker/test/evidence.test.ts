import { GAP_REASON } from "@doc-review/extraction/validation";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import { ModelCallError } from "../src/model.ts";
import {
  attemptRows,
  createTestDatabase,
  fakeModel,
  INVOICE_V1_ANSWERS,
  seedInvoice,
  type TestDatabase,
  testDeps,
  valueRows,
  versionRow,
} from "./harness.ts";

// A provider error that came with a body, and a reply that is JSON but not the schema.
async function failing(): Promise<string> {
  throw new ModelCallError("401 No auth credentials found", '{"error":"unauthorised"}');
}
async function invalid(): Promise<string> {
  return '{"fields": "not a list"}';
}

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(async () => {
  await db?.drop();
});

describe("evidence validation against the version's own text", () => {
  it("stores a hallucinated quote as a gap with a reason, never as a value", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const hallucinated = "Total Due: $9,999.00";
    const answers = INVOICE_V1_ANSWERS.map((entry) =>
      entry.field === "total_amount"
        ? { ...entry, value: "$9,999.00", quote: hallucinated }
        : entry,
    );
    const outcome = await extractVersion(
      testDeps(
        db.sql,
        fakeModel(() => answers),
      ),
      versionId,
    );

    expect(outcome).toBe("extracted");
    expect((await versionRow(db.sql, versionId)).status).toBe("extracted");
    const values = await valueRows(db.sql, versionId);
    expect(values).toHaveLength(5);
    const total = values.find((row) => row.field === "total_amount");
    expect(total).toMatchObject({
      value: null,
      quote: null,
      gap_reason: GAP_REASON.quoteNotInText,
      rejected_quote: hallucinated,
    });
    // The fields whose quotes are in the text keep their values.
    expect(values.filter((row) => row.value !== null).map((row) => row.field)).toEqual([
      "due_date",
      "invoice_number",
      "issue_date",
      "vendor_name",
    ]);
  });

  it("stores a field the model cannot find as a gap with the model's reason", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const answers = INVOICE_V1_ANSWERS.map((entry) =>
      entry.field === "due_date"
        ? { field: "due_date", value: null, quote: null, reason: "No due date is stated." }
        : entry,
    );
    await extractVersion(
      testDeps(
        db.sql,
        fakeModel(() => answers),
      ),
      versionId,
    );
    const due = (await valueRows(db.sql, versionId)).find((row) => row.field === "due_date");
    expect(due).toMatchObject({ value: null, gap_reason: "No due date is stated." });
  });
});

describe("a failure is a state with its prompt and raw response kept", () => {
  it("records a failed model call on the attempt and requeues the version", async () => {
    const { versionId } = await seedInvoice(db.sql);
    expect(await extractVersion(testDeps(db.sql, failing), versionId)).toBe("failed");

    expect((await versionRow(db.sql, versionId)).status).toBe("queued");
    const [attempt] = await attemptRows(db.sql, versionId);
    expect(attempt?.state).toBe("failed");
    expect(attempt?.model).toBe("test/fake-model");
    expect(attempt?.prompt).toContain("Invoice Number: INV-2025-0847");
    expect(attempt?.error).toContain("401 No auth credentials found");
    expect(attempt?.raw_response).toBe('{"error":"unauthorised"}');
  });

  it("keeps schema-invalid output as the raw response and fails after three attempts", async () => {
    const { versionId } = await seedInvoice(db.sql);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      expect(await extractVersion(testDeps(db.sql, invalid), versionId)).toBe("failed");
    }
    const version = await versionRow(db.sql, versionId);
    expect(version.status).toBe("failed");
    expect(version.failure_reason).toMatch(/after 3 attempts.*does not match the schema/su);
    const attempts = await attemptRows(db.sql, versionId);
    expect(attempts.map((row) => [row.state, row.raw_response])).toEqual([
      ["failed", '{"fields": "not a list"}'],
      ["failed", '{"fields": "not a list"}'],
      ["failed", '{"fields": "not a list"}'],
    ]);
    // A failed version is not claimed again until Retry.
    expect(await extractVersion(testDeps(db.sql, fakeModel()), versionId)).toBe("finished");
    expect(await valueRows(db.sql, versionId)).toEqual([]);
  });

  it("fails a PDF without text at once, without asking the model", async () => {
    const { versionId } = await seedInvoice(db.sql);
    await db.sql`update document_versions set pdf = ${Buffer.from("not a pdf")} where id = ${versionId}`;
    let called = false;
    const model = async () => {
      called = true;
      return "{}";
    };
    expect(await extractVersion(testDeps(db.sql, model), versionId)).toBe("failed");
    const version = await versionRow(db.sql, versionId);
    expect(version.status).toBe("failed");
    expect(version.failure_reason).toMatch(/The PDF could not be parsed/u);
    expect(called).toBe(false);
  });

  it("keeps a raw response that contains a NUL character and fails the attempt visibly", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const outcome = await extractVersion(
      testDeps(db.sql, () => Promise.resolve('{"fields": [\u0000')),
      versionId,
    );
    expect(outcome).toBe("failed");
    const [attempt] = await attemptRows(db.sql, versionId);
    expect(attempt?.state).toBe("failed");
    expect(attempt?.raw_response).toContain('{"fields": [');
    expect(attempt?.error).toContain("not JSON");
    expect((await versionRow(db.sql, versionId)).status).toBe("queued");
  });

  it("drops NUL characters the model returns instead of failing to store them", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const answers = INVOICE_V1_ANSWERS.map((entry) =>
      entry.field === "total_amount" ? { ...entry, quote: "Total\u0000 Due: $9,999.00" } : entry,
    );
    const outcome = await extractVersion(
      testDeps(
        db.sql,
        fakeModel(() => answers),
      ),
      versionId,
    );
    expect(outcome).toBe("extracted");
    const total = (await valueRows(db.sql, versionId)).find((row) => row.field === "total_amount");
    expect(total).toMatchObject({ value: null, rejected_quote: "Total Due: $9,999.00" });
  });

  it("retries an answer that leaves fields out instead of storing it as gaps", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const partial = INVOICE_V1_ANSWERS.filter((entry) => entry.field !== "total_amount");
    const outcome = await extractVersion(
      testDeps(
        db.sql,
        fakeModel(() => partial),
      ),
      versionId,
    );
    expect(outcome).toBe("failed");
    expect(await valueRows(db.sql, versionId)).toHaveLength(0);
    const [attempt] = await attemptRows(db.sql, versionId);
    expect(attempt?.error).toContain("4 of 5 expected fields (missing: total_amount)");
    expect(attempt?.raw_response).toContain("invoice_number");
    expect((await versionRow(db.sql, versionId)).status).toBe("queued");
  });
});
