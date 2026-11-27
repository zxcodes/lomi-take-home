import postgres, { type TransactionSql } from "postgres";

/** What generated queries run on: the pool or a transaction, so one query serves both. */
export type QuerySql = Pick<TransactionSql, "unsafe">;

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export function createPostgresClient(connectionString: string) {
  return postgres(connectionString, {
    // Transactions are short and never span an LLM call, so a few connections cover job
    // concurrency, lease renewals and the sweeper without crowding Postgres.
    max: 5,
    // A direct connection, no transaction-mode pooler in between, so prepared statements are
    // safe. Generated queries opt in per call through unsafe(); this covers tagged templates.
    prepare: true,
    connect_timeout: 10,
    // A lease is 30s and is renewed every 10s: a statement, lock wait or abandoned transaction
    // must give up well before a lease could expire underneath it.
    connection: {
      statement_timeout: 15_000,
      lock_timeout: 5_000,
      idle_in_transaction_session_timeout: 15_000,
    },
    // The default handler prints a raw object; keep stdout one JSON line per event.
    onnotice: (notice) => {
      console.log(
        JSON.stringify({
          event: "postgres_notice",
          severity: notice.severity,
          message: notice.message,
        }),
      );
    },
    // No custom `types`: int8 and numeric stay strings, matching the generated row types.
  });
}
