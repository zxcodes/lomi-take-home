import { createFileRoute, redirect, stripSearchParams } from "@tanstack/react-router";

import { RouteError } from "@/components/route-error";
import { DocumentListPage } from "@/features/documents/document-list";
import { DocumentListSkeleton } from "@/features/documents/document-list-skeleton";
import {
  DEFAULT_LIST_SEARCH,
  documentListQueryOptions,
  DocumentListSearch,
  lastPage,
} from "@/features/documents/document-queries";

export const Route = createFileRoute("/")({
  validateSearch: DocumentListSearch,
  search: { middlewares: [stripSearchParams(DEFAULT_LIST_SEARCH)] },
  // No `loaderDeps`: filters, sort and page are read by the component's own query. With them as
  // loader deps every keystroke in the search box made a new route match, and the router swapped
  // the page for its skeleton while that match loaded, taking the focus out of the box.
  loader: async ({ context, location }) => {
    // The clock that relative times count from. It travels with the loader data, so the
    // server-rendered "9 min ago" and the hydrated one are the same text.
    const now = Date.now();
    const query = DocumentListSearch.parse(location.search);
    const list = await context.queryClient.ensureQueryData(documentListQueryOptions(query));
    if (query.page > lastPage(list)) {
      throw redirect({ to: "/", search: { ...query, page: lastPage(list) }, replace: true });
    }
    return { now };
  },
  component: DocumentListPage,
  pendingComponent: DocumentListSkeleton,
  errorComponent: ({ error }) => (
    <RouteError
      title="Could not load documents"
      message={error instanceof Error ? error.message : "The server returned an unexpected error."}
    />
  ),
});
