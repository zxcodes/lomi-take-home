import { setTimeout as sleep } from "node:timers/promises";

import { claimVersion } from "@doc-review/database/extraction";
import { retryVersion } from "@doc-review/database/uploads";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import type { CallModel } from "../src/model.ts";
import { createExtractionQueue } from "../src/queue.ts";
import { sweepOnce } from "../src/sweeper.ts";
import {
  attemptRows,
  createTestDatabase,
  createTestRedis,
  fakeModel,
  heldModel,
  invoiceAnswers,
  lapseLeases,
  seedInvoice,
  TEST_TIMING,
  type TestDatabase,
  testDeps,
  type TestRedis,
  valueRows,
  versionRow,
} from "./harness.ts";

/** Answers only after more than two lease lengths. */
const slow: CallModel = async (prompt, signal) => {
  await sleep(TEST_TIMING.leaseMs * 2.5);
  return fakeModel()(prompt, signal);
};

let db: TestDatabase;
let redis: TestRedis;
beforeAll(async () => {
  [db, redis] = await Promise.all([createTestDatabase(), createTestRedis()]);
});
afterAll(async () => {
  await Promise.all([db?.drop(), redis?.close()]);
});

async function sweep() {
  const queue = createExtractionQueue(redis.connection, redis.prefix);
  try {
    await sweepOnce({ sql: db.sql, queue, log: () => {} });
  } finally {
    await queue.close();
  }
}

/** A worker that claims and then dies: no renewal, no outcome. */
async function claimAndCrash(versionId: string) {
  const claimed = await claimVersion(db.sql, versionId, TEST_TIMING.leaseMs);
  expect(claimed.outcome).toBe("claimed");
  await lapseLeases(db.sql, versionId);
}

describe("lease expiry and the attempt limit", () => {
  it("the sweeper recovers an attempt whose lease lapsed, and the version is re-run", async () => {
    const { documentId, versionId } = await seedInvoice(db.sql);
    await claimAndCrash(versionId);
    expect((await versionRow(db.sql, versionId)).status).toBe("extracting");

    await sweep();
    expect((await versionRow(db.sql, versionId)).status).toBe("queued");
    expect(await redis.connection.exists(`${redis.prefix}:extraction:${versionId}`)).toBe(1);

    expect(await extractVersion(testDeps(db.sql, fakeModel()), versionId)).toBe("extracted");
    const attempts = await attemptRows(db.sql, versionId);
    expect(attempts.map((row) => [row.attempt_no, row.state])).toEqual([
      [1, "expired"],
      [2, "succeeded"],
    ]);
    expect(attempts[0]?.error).toMatch(/stopped renewing its lease/u);
    expect(documentId).toBeTruthy();
  });

  it("after three lapsed attempts the version is failed with a reason, and Retry revives it", async () => {
    const { documentId, versionId } = await seedInvoice(db.sql);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await claimAndCrash(versionId);
      await sweep();
    }
    const failed = await versionRow(db.sql, versionId);
    expect(failed.status).toBe("failed");
    expect(failed.failure_reason).toMatch(/after 3 attempts.*stopped renewing its lease/su);
    expect(await claimVersion(db.sql, versionId, TEST_TIMING.leaseMs)).toEqual({
      outcome: "finished",
    });

    expect(await retryVersion(db.sql, { documentId })).toMatchObject({ versionId });
    expect((await versionRow(db.sql, versionId)).status).toBe("queued");
    expect(await extractVersion(testDeps(db.sql, fakeModel()), versionId)).toBe("extracted");
    expect(await valueRows(db.sql, versionId)).toHaveLength(5);
    expect((await attemptRows(db.sql, versionId)).map((row) => row.state)).toEqual([
      "expired",
      "expired",
      "expired",
      "succeeded",
    ]);
  });

  it("a live attempt keeps its lease past the lease length by renewing it", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const running = extractVersion(testDeps(db.sql, slow), versionId);
    // A sweep mid-call must not take the version away from a live, renewing attempt.
    await sleep(TEST_TIMING.leaseMs * 1.5);
    await sweep();
    expect(await running).toBe("extracted");
    expect((await attemptRows(db.sql, versionId)).map((row) => row.state)).toEqual(["succeeded"]);
  });

  it("a renewal that finds its lease gone aborts the model call and writes nothing", async () => {
    const { versionId } = await seedInvoice(db.sql);
    const held = heldModel(invoiceAnswers);
    // The model timeout is out of reach: only the renewal's abort can end the call in time.
    const timing = { ...TEST_TIMING, modelTimeoutMs: 60_000 };
    const running = extractVersion(testDeps(db.sql, held.callModel, timing), versionId);
    await held.called;
    await lapseLeases(db.sql, versionId);
    const deadline = sleep(TEST_TIMING.renewMs * 5).then(() => "still waiting on the model");
    expect(await Promise.race([running, deadline])).toBe("lost");
    expect(await valueRows(db.sql, versionId)).toEqual([]);
    expect((await attemptRows(db.sql, versionId))[0]?.raw_response).toBeNull();
  });
});
