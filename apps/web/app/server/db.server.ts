import { createPostgresClient } from "@doc-review/database/client";

import { readServerEnv } from "./config.server";

/** The web server's one Postgres pool. postgres.js connects on first query, not at import. */
export const sql: ReturnType<typeof createPostgresClient> = createPostgresClient(
  readServerEnv().DATABASE_URL,
);
