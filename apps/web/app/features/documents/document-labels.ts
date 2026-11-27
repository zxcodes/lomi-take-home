import type { DocumentType } from "@doc-review/protocol/documents";

export const DOCUMENT_TYPE_LABEL = {
  invoice: "Invoice",
  lease: "Lease",
  market_report: "Market report",
} as const satisfies Record<DocumentType, string>;

/** The attempt limit before a version ends `failed`; mirrors the worker's rule. */
export const MAX_ATTEMPTS = 3;

// Timestamps render in UTC so the server-rendered and hydrated text agree.
const timestampFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
});

/** `Nov 27, 09:12 UTC`. */
export function formatTimestamp(iso: string): string {
  return `${timestampFormat.format(new Date(iso))} UTC`;
}

const MINUTE_MS = 60_000;

/**
 * `Just now`, `9 min ago`, `3 h ago`, `2 d ago`. Pure in `now`, which the caller takes from
 * loader or query data, so the server and the browser render the same words.
 */
export function formatRelativeTime(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE_MS);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / (60 * 24))} d ago`;
}
