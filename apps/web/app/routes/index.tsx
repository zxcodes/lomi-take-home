import { createFileRoute } from "@tanstack/react-router";

import { RouteError } from "@/components/route-error";
import { DocumentListPage } from "@/features/documents/document-list";
import { DocumentListSkeleton } from "@/features/documents/document-list-skeleton";
import { documentListQueryOptions } from "@/features/documents/document-queries";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(documentListQueryOptions()),
  component: DocumentListPage,
  pendingComponent: DocumentListSkeleton,
  errorComponent: ({ error }) => (
    <RouteError
      title="Could not load documents"
      message={error instanceof Error ? error.message : "The server returned an unexpected error."}
    />
  ),
});
