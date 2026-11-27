import { EXTRACTION_QUEUE, type ExtractionJob } from "@doc-review/protocol/extraction-queue";
import { Queue } from "bullmq";
import { Redis } from "ioredis";

import { readServerEnv } from "./config.server";

// Redis only delivers version ids. The version is already committed as queued in Postgres
// before anything here runs, and the worker's sweeper re-enqueues queued versions that Redis
// never received, so every function in this file is best effort and never throws.

const ENQUEUE_TIMEOUT_MS = 1_000;

const redis = new Redis(readServerEnv().REDIS_URL, {
  // Fail a command at once while disconnected instead of buffering it: an upload must not
  // wait on Redis, and the sweeper covers what fails.
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
  connectTimeout: 2_000,
  // Keeps reconnecting in the background, so the queue recovers when Redis comes back.
  retryStrategy: (attempt) => Math.min(attempt * 500, 5_000),
});

let lastErrorLoggedAt = 0;
function logRedisError(error: Error) {
  // A down Redis errors on every reconnect; one line every 30s is enough to see it.
  const now = Date.now();
  if (now - lastErrorLoggedAt < 30_000) return;
  lastErrorLoggedAt = now;
  // A refused connection is an AggregateError with an empty message; its name still says what.
  console.error(JSON.stringify({ event: "redis_error", message: error.message || error.name }));
}

// Statuses in which ioredis has lost the connection and is retrying: an enqueue now can only
// fail, so it is skipped without waiting. While still connecting, the enqueue waits (bounded).
const DISCONNECTED = new Set(["reconnecting", "close", "end"]);
// Without listeners an `error` event would throw and take the process down.
redis.on("error", logRedisError);

const queue = new Queue<ExtractionJob>(EXTRACTION_QUEUE, { connection: redis });
queue.on("error", logRedisError);

/**
 * Hands the version to the worker. Resolves within ENQUEUE_TIMEOUT_MS whatever Redis does; a
 * failure is logged and left to the sweeper.
 */
export async function enqueueExtraction(versionId: string): Promise<void> {
  if (DISCONNECTED.has(redis.status)) {
    console.error(JSON.stringify({ event: "enqueue_skipped", versionId, redis: redis.status }));
    return;
  }
  const job: ExtractionJob = { versionId };
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ENQUEUE_TIMEOUT_MS);
  });
  try {
    const outcome = await Promise.race([
      // The version id as job id: a duplicate enqueue while the job waits is a no-op. Removing
      // finished jobs keeps that id free for the next retry of the same version.
      queue.add("extract", job, { jobId: versionId, removeOnComplete: true, removeOnFail: true }),
      timeout,
    ]);
    if (outcome === "timeout") {
      console.error(JSON.stringify({ event: "enqueue_timeout", versionId }));
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "enqueue_failed",
        versionId,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  } finally {
    clearTimeout(timer);
  }
}
