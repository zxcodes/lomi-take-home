import { setTimeout as sleep } from "node:timers/promises";

import { createDocument } from "@doc-review/database/uploads";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import type { CallModel } from "../src/model.ts";
import { createExtractionQueue, enqueueVersions, startExtractionWorker } from "../src/queue.ts";
import { startSweeper } from "../src/sweeper.ts";
import {
  attemptRows,
  createTestDatabase,
  createTestRedis,
  fakeModel,
  lapseLeases,
  readFixturePdf,
  seedInvoice,
  type Sql,
  type TestDatabase,
  testDeps,
  type TestRedis,
  waitFor,
} from "./harness.ts";

/** Never answers; only its abort signal ends it. */
const hanging: CallModel = (_prompt, signal) =>
  new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

let db: TestDatabase;
let redis: TestRedis;
beforeAll(async () => {
  [db, redis] = await Promise.all([createTestDatabase(), createTestRedis()]);
});
afterAll(async () => {
  await Promise.all([db?.drop(), redis?.close()]);
});

async function statuses(sql: Sql, ids: readonly string[]) {
  const rows = await sql<{ status: string }[]>`
    select status from document_versions where id = any(${ids}::uuid[])`;
  return rows.map((row) => row.status);
}

/** One worker process: the BullMQ consumer and the sweeper, as main.ts wires them. */
function startProcess(callModel: CallModel) {
  const deps = testDeps(db.sql, callModel);
  const queue = createExtractionQueue(redis.connection, redis.prefix);
  const worker = startExtractionWorker(
    redis.connection,
    redis.prefix,
    (id) => extractVersion(deps, id),
    deps.log,
  );
  const sweeper = startSweeper({ sql: db.sql, queue, log: deps.log }, 300);
  return {
    queue,
    // A crash: stop taking jobs at once and abandon running attempts without an outcome.
    async kill() {
      await sweeper.stop();
      await worker.close(true);
      await queue.close();
    },
  };
}

describe("a Redis flush with versions queued and mid-extraction", () => {
  it("every version ends extracted; none is stuck", async () => {
    const lease = await createDocument(db.sql, {
      id: "doc-lease-001",
      type: "lease",
      title: "Lease excerpt",
      fileName: "lease-excerpt-001.pdf",
      pdf: await readFixturePdf("documents/lease-excerpt-001.pdf"),
    });
    const invoice = await seedInvoice(db.sql);
    if (lease === null) throw new Error("lease already seeded");
    const ids = [invoice.versionId, lease.versionId];

    // The first process hangs inside every model call, so its attempts are mid-extraction when
    // Redis loses everything and the process dies.
    const first = startProcess(hanging);
    await enqueueVersions(first.queue, ids);
    await waitFor(async () =>
      (await statuses(db.sql, ids)).every((status) => status === "extracting"),
    );

    // A third version is queued in Postgres but never reached Redis.
    const late = await seedInvoice(db.sql);
    const all = [...ids, late.versionId];

    await first.kill();
    // The process is gone, so nothing renews its leases: they lapse. (In this test the attempts
    // live on in the test process; the lapse is what makes their renewal stop them.)
    for (const id of ids) await lapseLeases(db.sql, id);
    expect(await redis.flush()).toBeGreaterThan(0);
    expect(await redis.flush()).toBe(0);

    // The restarted process has only Postgres to go on.
    await sleep(100);
    const second = startProcess(fakeModel());
    try {
      await waitFor(
        async () => (await statuses(db.sql, all)).every((status) => status === "extracted"),
        20_000,
      );
    } finally {
      await second.kill();
    }
    for (const id of ids) {
      expect((await attemptRows(db.sql, id)).map((row) => row.state)).toEqual([
        "expired",
        "succeeded",
      ]);
    }
    expect((await attemptRows(db.sql, late.versionId)).map((row) => row.state)).toEqual([
      "succeeded",
    ]);
  });
});
