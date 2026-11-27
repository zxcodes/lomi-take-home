import { queryOptions } from "@tanstack/react-query";

import {
  DOCUMENTS_KEY,
  isExtractionRunning,
  POLL_INTERVAL_MS,
} from "@/features/documents/document-queries";
import { getDocument } from "@/server/documents.functions";

/** One document at one version; `version` undefined means the current one. */
export function documentDetailQueryOptions(documentId: string, version: number | undefined) {
  return queryOptions({
    queryKey: [...DOCUMENTS_KEY, "detail", documentId, version ?? "current"],
    queryFn: () => getDocument({ data: { documentId, version } }),
    // Poll while either the viewed version or the current one can still change on its own.
    refetchInterval: (query) => {
      const detail = query.state.data;
      if (detail === undefined) return false;
      return isExtractionRunning(detail.status) || isExtractionRunning(detail.version.status)
        ? POLL_INTERVAL_MS
        : false;
    },
  });
}
