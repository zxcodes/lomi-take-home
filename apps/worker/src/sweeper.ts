import type { createPostgresClient } from "@doc-review/database/client";
import { sweepVersions } from "@doc-review/database/extraction";
import type { Queue } from "bullmq";

import { describeError, type Log } from "./log.ts";
import { enqueueVersions } from "./queue.ts";

type Sql = ReturnType<typeof createPostgresClient>;

/** How often the sweeper reconciles Postgres with the queue. */
export const SWEEP_INTERVAL_MS = 5_000;
/** An enqueue that Redis does not answer in time is abandoned until the next sweep. */
const ENQUEUE_TIMEOUT_MS = 3_000;

export type SweepDeps = { readonly sql: Sql; readonly queue: Queue; readonly log: Log };

async function withTimeout(work: Promise<void>, milliseconds: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${milliseconds}ms`)), milliseconds);
  });
  try {
    await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One reconciliation. Postgres first, and alone: lapsed leases expire, versions out of attempts
 * fail, orphaned extracting versions go back to queued. Then every queued version is enqueued,
 * best effort. This is what recovers a crash mid-extraction and a Redis flush.
 */
export async function sweepOnce(deps: SweepDeps): Promise<void> {
  const report = await sweepVersions(deps.sql);
  if (report.exhausted > 0) deps.log("versions_exhausted", { count: report.exhausted });
  if (report.requeued > 0) deps.log("versions_requeued", { count: report.requeued });
  try {
    await withTimeout(enqueueVersions(deps.queue, report.queued), ENQUEUE_TIMEOUT_MS);
  } catch (error) {
    deps.log("enqueue_failed", { count: report.queued.length, error: describeError(error) });
  }
}

/** Sweeps now and every `intervalMs` until stopped; a failed sweep is logged and retried. */
export function startSweeper(deps: SweepDeps, intervalMs: number) {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let running: Promise<void> = Promise.resolve();
  const sweep = async () => {
    try {
      await sweepOnce(deps);
    } catch (error) {
      deps.log("sweep_failed", { error: describeError(error) });
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };
  const tick = () => {
    running = sweep();
  };
  tick();
  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
