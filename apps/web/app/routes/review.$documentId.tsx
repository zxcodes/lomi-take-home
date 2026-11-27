import { File02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import { RouteError } from "@/components/route-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ReviewPage } from "@/features/review/review-page";
import { documentDetailQueryOptions } from "@/features/review/review-queries";
import { ReviewSkeleton } from "@/features/review/review-skeleton";

// `?version=N` opens an older version read-only. Anything else opens the current one.
const ReviewSearch = z.object({
  version: z.number().int().positive().optional().catch(undefined),
});

export const Route = createFileRoute("/review/$documentId")({
  validateSearch: ReviewSearch,
  loaderDeps: ({ search }) => ({ version: search.version }),
  loader: ({ context, params, deps }) =>
    context.queryClient.ensureQueryData(
      documentDetailQueryOptions(params.documentId, deps.version),
    ),
  component: ReviewRoute,
  pendingComponent: ReviewSkeleton,
  errorComponent: ({ error }) => (
    <RouteError
      title="Could not load this document"
      message={error instanceof Error ? error.message : "The server returned an unexpected error."}
    />
  ),
  notFoundComponent: DocumentNotFound,
});

function DocumentNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <Card className="min-h-90">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HugeiconsIcon icon={File02Icon} strokeWidth={1.75} />
            </EmptyMedia>
            <EmptyTitle>Document not found</EmptyTitle>
            <EmptyDescription>
              There is no document with this id, or no such version of it.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" asChild>
              <Link to="/">Documents</Link>
            </Button>
          </EmptyContent>
        </Empty>
      </Card>
    </main>
  );
}

function ReviewRoute() {
  const { documentId } = Route.useParams();
  const { version } = Route.useSearch();
  return <ReviewPage documentId={documentId} version={version} />;
}
