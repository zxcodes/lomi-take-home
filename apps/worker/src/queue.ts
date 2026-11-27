import { EXTRACTION_QUEUE, ExtractionJob } from "@doc-review/protocol/extraction-queue";
import { type ConnectionOptions, Queue, Worker } from "bullmq";

import type { Log } from "./log.ts";
import { describeError } from "./log.ts";

/** BullMQ's default key prefix, which the web app's enqueue also uses. */
export const QUEUE_PREFIX = "bull";
/** Jobs processed at once by one worker process: each mostly waits on the model. */
const WORKER_CONCURRENCY = 3;

// The job id is the version id, so a version is in the queue at most once however many times
// it is enqueued. Postgres drives retries, so BullMQ never retries and keeps no finished jobs:
// a removed job frees its id for the sweeper's next enqueue.
const JOB_OPTIONS = { attempts: 1, removeOnComplete: true, removeOnFail: true } as const;

export function createExtractionQueue(connection: ConnectionOptions, prefix: string): Queue {
  const queue = new Queue(EXTRACTION_QUEUE, { connection, prefix });
  // Without a listener BullMQ prints every connection error as a raw stack. The enqueue that
  // failed is logged by the sweeper, and the outage by the worker's connection.
  queue.on("error", () => {});
  return queue;
}

/** Adds one job per version id; ids already waiting or running are left as they are. */
export async function enqueueVersions(queue: Queue, versionIds: readonly string[]): Promise<void> {
  if (versionIds.length === 0) return;
  await queue.addBulk(
    versionIds.map((versionId) => ({
      name: "extract",
      data: { versionId } satisfies ExtractionJob,
      opts: { ...JOB_OPTIONS, jobId: versionId },
    })),
  );
}

export function startExtractionWorker(
  connection: ConnectionOptions,
  prefix: string,
  extract: (versionId: string) => Promise<string>,
  log: Log,
): Worker {
  const worker = new Worker(
    EXTRACTION_QUEUE,
    async (job) => {
      const parsed = ExtractionJob.safeParse(job.data);
      if (!parsed.success) {
        // Nothing to retry: the sweeper enqueues every queued version with a valid id.
        log("job_rejected", { error: `Invalid job ${job.id ?? "without id"}` });
        return;
      }
      await extract(parsed.data.versionId);
    },
    { connection, prefix, concurrency: WORKER_CONCURRENCY },
  );
  // Without a listener an emitted error is thrown; a Redis outage must only be logged, and
  // BullMQ repeats it on every reconnect, so each distinct error is logged once until a job
  // runs again.
  let lastError: string | undefined;
  worker.on("error", (error) => {
    const message = describeError(error);
    if (message === lastError) return;
    lastError = message;
    log("queue_error", { error: message });
  });
  worker.on("active", () => {
    lastError = undefined;
  });
  worker.on("failed", (job, error) =>
    log("job_failed", { versionId: job?.id, error: describeError(error) }),
  );
  return worker;
}
