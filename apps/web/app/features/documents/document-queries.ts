import {
  DocumentBucket,
  type DocumentList,
  type DocumentListQuery,
  DocumentSort,
  type StoredVersionStatus,
} from "@doc-review/protocol/api";
import { DocumentType } from "@doc-review/protocol/documents";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { listDocuments } from "@/server/documents.functions";

/** Every document query lives under this key, so one invalidation refreshes list and detail. */
export const DOCUMENTS_KEY = ["documents"] as const;

/** Status changes a few times per document, so a short poll is enough; nothing streams. */
export const POLL_INTERVAL_MS = 2000;

/** Queued and extracting are the only states that change without a user action. */
export function isExtractionRunning(status: StoredVersionStatus): boolean {
  return status === "queued" || status === "extracting";
}

/** The page sizes the footer offers. */
export const PAGE_SIZES = [15, 30, 50] as const;

/**
 * The list's state, kept in the URL of `/`. Every value falls back to its default instead of
 * failing, so a hand-edited or stale link still opens the list. A search like `?q=123` arrives
 * as a number from the router's JSON search parsing, so `q` takes either.
 */
export const DocumentListSearch = z.object({
  bucket: DocumentBucket.default("all").catch("all"),
  type: DocumentType.optional().catch(undefined),
  q: z
    .union([z.string(), z.number()])
    .transform((value) => String(value).trim().slice(0, 200))
    .transform((value) => (value === "" ? undefined : value))
    .optional()
    .catch(undefined),
  sort: DocumentSort.default("updated").catch("updated"),
  page: z.number().int().min(1).max(1_000_000).default(1).catch(1),
  pageSize: z
    .union([z.literal(PAGE_SIZES[0]), z.literal(PAGE_SIZES[1]), z.literal(PAGE_SIZES[2])])
    .default(15)
    .catch(15),
});
export type DocumentListSearch = z.infer<typeof DocumentListSearch>;

/** The defaults, left out of the URL. */
export const DEFAULT_LIST_SEARCH = {
  bucket: "all",
  sort: "updated",
  page: 1,
  pageSize: 15,
} as const satisfies Partial<DocumentListSearch>;

/** The last page that has rows; 1 when nothing matches. */
export function lastPage(list: Pick<DocumentList, "total" | "pageSize">): number {
  return Math.max(1, Math.ceil(list.total / list.pageSize));
}

export function documentListQueryOptions(query: DocumentListQuery) {
  return queryOptions({
    queryKey: [...DOCUMENTS_KEY, "list", query],
    queryFn: () => listDocuments({ data: query }),
    // A new filter or page keeps the previous rows on screen until its own rows arrive.
    placeholderData: keepPreviousData,
    // Counts cover every bucket under the current type and search, so a document that is
    // queued or extracting on another tab still keeps this page polling.
    refetchInterval: (current) =>
      (current.state.data?.counts.progress ?? 0) > 0 ? POLL_INTERVAL_MS : false,
  });
}
