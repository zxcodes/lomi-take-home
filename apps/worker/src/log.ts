// One JSON line per event on stdout, so `docker compose logs` stays greppable.

interface LogFields {
  attemptId?: string;
  attemptNo?: number;
  count?: number;
  dependency?: string;
  documentId?: string;
  error?: string;
  outcome?: string;
  signal?: string;
  versionId?: string;
}

export type Log = (event: string, fields?: LogFields) => void;

export const log: Log = (event, fields = {}) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
};

export function describeError(cause: unknown): string {
  // A refused localhost connection fails once per address family, as one message-less error.
  if (cause instanceof AggregateError) return cause.errors.map(describeError).join("; ");
  return cause instanceof Error ? cause.message : String(cause);
}
