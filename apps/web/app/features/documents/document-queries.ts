import type { StoredVersionStatus } from "@doc-review/protocol/api";
import { queryOptions } from "@tanstack/react-query";

import { listDocuments } from "@/server/documents.functions";

/** Every document query lives under this key, so one invalidation refreshes list and detail. */
export const DOCUMENTS_KEY = ["documents"] as const;

/** Status changes a few times per document, so a short poll is enough; nothing streams. */
export const POLL_INTERVAL_MS = 2000;

/** Queued and extracting are the only states that change without a user action. */
export function isExtractionRunning(status: StoredVersionStatus): boolean {
  return status === "queued" || status === "extracting";
}

export function documentListQueryOptions() {
  return queryOptions({
    queryKey: [...DOCUMENTS_KEY, "list"],
    queryFn: () => listDocuments(),
    refetchInterval: (query) =>
      query.state.data?.some((document) => isExtractionRunning(document.status))
        ? POLL_INTERVAL_MS
        : false,
  });
}
