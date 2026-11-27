import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

import { createPostgresClient } from "@doc-review/database/client";
import { Redis } from "ioredis";

import { readConfig } from "./config.ts";

// The compose healthcheck reads this file's age; keep its path and stale window in step.
const HEARTBEAT_FILE = "/tmp/doc-review-worker.heartbeat";
const HEARTBEAT_INTERVAL_MS = 5_000;
const STARTUP_WAIT_MS = 30_000;
const STARTUP_RETRY_MS = 1_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

interface LogFields {
  dependency?: string;
  error?: string;
  signal?: string;
}

function log(event: string, fields: LogFields = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
}

function describe(cause: unknown): string {
  // A refused localhost connection fails once per address family, as one message-less error.
  if (cause instanceof AggregateError) return cause.errors.map(describe).join("; ");
  return cause instanceof Error ? cause.message : String(cause);
}

async function withTimeout(work: Promise<void>, milliseconds: number): Promise<void> {
  const timer = new AbortController();
  const expired = sleep(milliseconds, undefined, { signal: timer.signal }).then(() => {
    throw new Error("no answer");
  });
  try {
    await Promise.race([work, expired]);
  } finally {
    timer.abort();
  }
}

async function waitUntilReachable(dependency: string, probe: () => Promise<void>): Promise<void> {
  const deadline = Date.now() + STARTUP_WAIT_MS;
  let lastError: string | undefined;
  for (;;) {
    try {
      await withTimeout(probe(), Math.max(deadline - Date.now(), 0));
      log("dependency_ready", { dependency });
      return;
    } catch (error) {
      const message = describe(error);
      if (deadline - Date.now() < STARTUP_RETRY_MS) {
        throw new Error(
          `${dependency} unreachable within ${STARTUP_WAIT_MS / 1_000}s: ${message}`,
          {
            cause: error,
          },
        );
      }
      if (message !== lastError) {
        lastError = message;
        log("dependency_waiting", { dependency, error: message });
      }
      await sleep(STARTUP_RETRY_MS);
    }
  }
}

let config: ReturnType<typeof readConfig>;
try {
  config = readConfig();
} catch (error) {
  log("startup_failed", { error: describe(error) });
  process.exit(1);
}

log("starting");
const sql = createPostgresClient(config.DATABASE_URL);
// Redis only delivers job ids that the sweeper rebuilds from Postgres, so an outage after
// startup is waited out, never fatal: ioredis reconnects with backoff, and a null
// maxRetriesPerRequest (which BullMQ requires of a worker connection) holds commands until then.
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null });

let stopping = false;
let redisError: string | undefined;
redis.on("ready", () => {
  redisError = undefined;
  log("redis_ready");
});
// ioredis emits an error on every failed reconnect; log each distinct one once per outage.
redis.on("error", (error: Error) => {
  const message = describe(error);
  if (stopping || message === redisError) return;
  redisError = message;
  log("redis_error", { error: message });
});

let heartbeatTimer: NodeJS.Timeout | undefined;
let postgresReachable = true;
// A beat proves both that the event loop turns and that Postgres answers; Redis is left out
// so its outage never marks the worker unhealthy.
async function beat() {
  try {
    await sql`select 1`;
    await writeFile(HEARTBEAT_FILE, new Date().toISOString());
    if (!postgresReachable) log("postgres_reachable");
    postgresReachable = true;
  } catch (error) {
    if (postgresReachable) log("postgres_unreachable", { error: describe(error) });
    postgresReachable = false;
  }
  if (!stopping) heartbeatTimer = setTimeout(() => void beat(), HEARTBEAT_INTERVAL_MS);
}

async function shutdown(signal: NodeJS.Signals) {
  if (stopping) {
    log("shutdown_forced", { signal });
    process.exit(1);
  }
  stopping = true;
  log("shutdown_started", { signal });
  clearTimeout(heartbeatTimer);
  setTimeout(() => {
    log("shutdown_timed_out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
  try {
    redis.disconnect();
    await sql.end({ timeout: 5 });
  } catch (error) {
    log("shutdown_failed", { error: describe(error) });
    process.exit(1);
  }
  log("stopped");
  process.exit(0);
}
process.on("SIGTERM", (signal) => void shutdown(signal));
process.on("SIGINT", (signal) => void shutdown(signal));

try {
  await Promise.all([
    waitUntilReachable("postgres", async () => {
      await sql`select 1`;
    }),
    waitUntilReachable("redis", async () => {
      await redis.ping();
    }),
  ]);
} catch (error) {
  log("startup_failed", { error: describe(error) });
  redis.disconnect();
  await sql.end({ timeout: 5 });
  process.exit(1);
}

await beat();
log("started");
