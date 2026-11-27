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
