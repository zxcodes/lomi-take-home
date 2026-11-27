import { claimVersion, commitExtraction } from "@doc-review/database/extraction";
import { addVersion } from "@doc-review/database/uploads";
import { validateModelOutput } from "@doc-review/extraction/validation";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import type { CallModel } from "../src/model.ts";
import { parsePdf } from "../src/pdf.ts";
import { createExtractionQueue } from "../src/queue.ts";
import { sweepOnce } from "../src/sweeper.ts";
import {
  attemptRows,
  createTestDatabase,
  createTestRedis,
  fakeModel,
  heldModel,
  INVOICE_V1_ANSWERS,
  lapseLeases,
  readFixturePdf,
  seedInvoice,
  TEST_TIMING,
  type TestDatabase,
  testDeps,
  type TestRedis,
  valueRows,
  versionRow,
} from "./harness.ts";

let db: TestDatabase;
let redis: TestRedis;
beforeAll(async () => {
  [db, redis] = await Promise.all([createTestDatabase(), createTestRedis()]);
});
afterAll(async () => {
  await Promise.all([db?.drop(), redis?.close()]);
});

// Renewal is pushed past the test so the late result reaches the commit: the commit's own
// guard is what is under test, not the renewal's abort.
const NO_RENEWAL = { ...TEST_TIMING, renewMs: 60_000 };

describe("a late commit writes nothing", () => {
  it("from an attempt whose lease lapsed while another worker took the version over", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const queue = createExtractionQueue(redis.connection, redis.prefix);
    const second = heldModel();
    let takeover: Promise<string> | undefined;
    // Worker A stalls past its lease; the sweeper takes the version back and worker B claims
    // it, so the version is `extracting` again, owned by B, when A's late result arrives.
    const stalled: CallModel = async (prompt, signal) => {
      await lapseLeases(db.sql, versionId);
      await sweepOnce({ sql: db.sql, queue, log: () => {} });
      takeover = extractVersion(testDeps(db.sql, second.callModel), versionId);
      await second.called;
      return fakeModel()(prompt, signal);
    };
    try {
      expect(await extractVersion(testDeps(db.sql, stalled, NO_RENEWAL), versionId)).toBe("lost");
    } finally {
      await queue.close();
    }
    expect(await valueRows(db.sql, versionId)).toEqual([]);
    expect((await versionRow(db.sql, versionId)).status).toBe("extracting");
    const [late, owner] = await attemptRows(db.sql, versionId);
    expect([late?.state, owner?.state]).toEqual(["expired", "running"]);
    // Not even the raw response of the late attempt is written.
    expect(late?.raw_response).toBeNull();

    // B, the owner, then commits normally.
    second.release();
    expect(await takeover).toBe("extracted");
    expect(await valueRows(db.sql, versionId)).toHaveLength(5);
    const [, succeeded] = await attemptRows(db.sql, versionId);
    expect(succeeded?.state).toBe("succeeded");
    const [committed] = await db.sql<{ attempts: number }[]>`
      select count(distinct attempt_id)::int as attempts from extracted_values
      where version_id = ${versionId}`;
    expect(committed?.attempts).toBe(1);
  });

  it("from a stale lease committing directly while another attempt owns the version", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const stale = await claimVersion(db.sql, versionId, TEST_TIMING.leaseMs);
    if (stale.outcome !== "claimed") throw new Error(`Expected a claim, got ${stale.outcome}`);
    await lapseLeases(db.sql, versionId);
    const owner = await claimVersion(db.sql, versionId, TEST_TIMING.leaseMs);
    expect(owner.outcome).toBe("claimed");

    const text = await parsePdf(await readFixturePdf("documents/invoice-001.pdf"));
    const results = validateModelOutput(
      EXPECTED_FIELDS.invoice,
      { fields: [...INVOICE_V1_ANSWERS] },
      text,
    );
    const lease = { attemptId: stale.claim.attemptId, leaseToken: stale.claim.leaseToken };
    expect(
      await commitExtraction(db.sql, lease, { results, parsedText: text, rawResponse: "{}" }),
    ).toBe("lost");
    expect(await valueRows(db.sql, versionId)).toEqual([]);
    expect((await versionRow(db.sql, versionId)).status).toBe("extracting");
  });

  it("from a version superseded mid-extraction; the new version extracts normally", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    const held = heldModel();
    const running = extractVersion(testDeps(db.sql, held.callModel, NO_RENEWAL), v1);
    await held.called;

    const v2 = await addVersion(db.sql, {
      documentId,
      fileName: "invoice-001.v2.pdf",
      pdf: await readFixturePdf("documents/invoice-001.v2.pdf"),
    });
    if (v2 === null) throw new Error("addVersion found no document");
    held.release();

    expect(await running).toBe("lost");
    expect((await versionRow(db.sql, v1)).status).toBe("superseded");
    expect(await valueRows(db.sql, v1)).toEqual([]);
    expect((await attemptRows(db.sql, v1)).map((row) => row.state)).toEqual(["cancelled"]);

    expect(await extractVersion(testDeps(db.sql, fakeModel()), v2.versionId)).toBe("extracted");
    const values = await valueRows(db.sql, v2.versionId);
    expect(values.map((row) => [row.field, row.value])).toContainEqual([
      "total_amount",
      "$6,126.45",
    ]);
    // v1 never extracted, so there is nothing to carry from.
    expect((await versionRow(db.sql, v2.versionId)).carried_from_version_id).toBeNull();
  });
});
