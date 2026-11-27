import { claimVersion, commitExtraction } from "@doc-review/database/extraction";
import { validateModelOutput } from "@doc-review/extraction/validation";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import { parsePdf } from "../src/pdf.ts";
import { createExtractionQueue, enqueueVersions, startExtractionWorker } from "../src/queue.ts";
import {
  createTestDatabase,
  createTestRedis,
  fakeModel,
  INVOICE_V1_ANSWERS,
  readFixturePdf,
  seedInvoice,
  type TestDatabase,
  testDeps,
  type TestRedis,
  valueRows,
  versionRow,
  waitFor,
} from "./harness.ts";

let db: TestDatabase;
let redis: TestRedis;
beforeAll(async () => {
  [db, redis] = await Promise.all([createTestDatabase(), createTestRedis()]);
});
afterAll(async () => {
  await Promise.all([db?.drop(), redis?.close()]);
});

async function valueCountsByField(versionId: string) {
  return db.sql<{ field: string; rows: number }[]>`
    select field, count(*)::int as rows from extracted_values
    where version_id = ${versionId} group by field order by field`;
}

const ONE_PER_FIELD = EXPECTED_FIELDS.invoice
  .map(({ field }) => ({ field, rows: 1 }))
  .sort((a, b) => a.field.localeCompare(b.field));

describe("extracting the same version twice", () => {
  it("a second job for an extracted version writes nothing", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const deps = testDeps(db.sql, fakeModel());
    const queue = createExtractionQueue(redis.connection, redis.prefix);
    const worker = startExtractionWorker(
      redis.connection,
      redis.prefix,
      (id) => extractVersion(deps, id),
      deps.log,
    );
    try {
      await enqueueVersions(queue, [versionId]);
      await waitFor(async () => (await versionRow(db.sql, versionId)).status === "extracted");
      // An impatient user, a duplicate delivery, a retry: the same id again, through the queue
      // and directly.
      await enqueueVersions(queue, [versionId]);
      await waitFor(async () => (await queue.getJobCounts("wait", "active")).wait === 0);
      await waitFor(async () => (await queue.getJobCounts("active")).active === 0);
      expect(await extractVersion(deps, versionId)).toBe("finished");
    } finally {
      await worker.close();
      await queue.close();
    }
    expect(await valueCountsByField(versionId)).toEqual(ONE_PER_FIELD);
  });

  it("two workers racing for one version: one extracts, one is turned away", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const deps = testDeps(db.sql, fakeModel());
    const outcomes = await Promise.all([
      extractVersion(deps, versionId),
      extractVersion(deps, versionId),
    ]);
    expect(outcomes.sort()).toEqual(["busy", "extracted"]);
    expect(await valueCountsByField(versionId)).toEqual(ONE_PER_FIELD);
  });

  it("a forced second commit of the same attempt writes nothing", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const claimed = await claimVersion(db.sql, versionId, 30_000);
    if (claimed.outcome !== "claimed") throw new Error(`Expected a claim, got ${claimed.outcome}`);
    const lease = { attemptId: claimed.claim.attemptId, leaseToken: claimed.claim.leaseToken };
    const text = await parsePdf(await readFixturePdf("documents/invoice-001.pdf"));
    const results = validateModelOutput(
      EXPECTED_FIELDS.invoice,
      { fields: [...INVOICE_V1_ANSWERS] },
      text,
    );
    const extraction = { results, parsedText: text, rawResponse: "{}" };

    expect(await commitExtraction(db.sql, lease, extraction)).toBe("written");
    expect(await commitExtraction(db.sql, lease, extraction)).toBe("lost");
    expect(await valueCountsByField(versionId)).toEqual(ONE_PER_FIELD);
  });

  it("the stored values are the validated ones, one row per expected field", async () => {
    const { versionId } = await seedInvoice(db.sql);
    await extractVersion(testDeps(db.sql, fakeModel()), versionId);
    const values = await valueRows(db.sql, versionId);
    expect(values.map((row) => [row.field, row.value])).toEqual([
      ["due_date", "2025-10-14"],
      ["invoice_number", "INV-2025-0847"],
      ["issue_date", "2025-09-14"],
      ["total_amount", "$5,230.29"],
      ["vendor_name", "Meridian Office Supplies LLC"],
    ]);
  });
});
