import type { DocumentSummary } from "@doc-review/protocol/api";
import { File02Icon, RefreshIcon, Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import { DOCUMENT_TYPE_LABEL, formatTimestamp } from "./document-labels";
import { ProgressSummary } from "./progress-summary";
import { useRetryExtraction } from "./use-retry-extraction";
import { VersionStatusBadge } from "./version-status-badge";

/**
 * One document. The title link stretches over the whole row; the trailing action sits above
 * it, so a row is one target without nesting a button inside a link.
 */
export function DocumentRow({
  document,
  onUploadVersion,
}: {
  document: DocumentSummary;
  onUploadVersion: (documentId: string) => void;
}) {
  return (
    <div className="relative flex min-w-0 items-center gap-3 px-3.5 py-2.5 transition-colors duration-150 ease-out has-[a:hover]:bg-foreground/5 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring">
      <HugeiconsIcon
        icon={File02Icon}
        strokeWidth={1.75}
        className="size-4 text-muted-foreground"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          to="/review/$documentId"
          params={{ documentId: document.id }}
          className="truncate text-sm font-strong outline-none after:absolute after:inset-0"
        >
          {document.title}
        </Link>
        <div className="flex min-w-0 items-center gap-1 truncate text-ui text-muted-foreground">
          {DOCUMENT_TYPE_LABEL[document.type]}
          <span aria-hidden="true" className="text-faint-foreground">
            ·
          </span>
          v{document.currentVersion}
          <span aria-hidden="true" className="text-faint-foreground">
            ·
          </span>
          uploaded {formatTimestamp(document.createdAt)}
        </div>
      </div>
      <RowDetail document={document} />
      <span className="flex w-26 shrink-0 justify-end">
        <VersionStatusBadge status={document.status} />
      </span>
      <span className="relative z-10 flex shrink-0 items-center">
        {document.status === "failed" ? (
          <RetryButton documentId={document.id} />
        ) : (
          <Button variant="ghost" size="xs" onClick={() => onUploadVersion(document.id)}>
            <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
            New version
          </Button>
        )}
      </span>
    </div>
  );
}

function RowDetail({ document }: { document: DocumentSummary }) {
  switch (document.status) {
    case "extracted":
      return <ProgressSummary progress={document.progress} />;
    case "failed":
      return (
        <span
          title={document.failureReason ?? undefined}
          className="max-w-85 min-w-0 truncate text-ui text-danger"
        >
          {document.failureReason ?? "Extraction failed without a stored reason."}
        </span>
      );
    case "extracting":
      return <span className="shrink-0 text-ui text-muted-foreground">Extraction running</span>;
    case "queued":
      return <span className="shrink-0 text-ui text-muted-foreground">Waiting for a worker</span>;
  }
}

function RetryButton({ documentId }: { documentId: string }) {
  const retry = useRetryExtraction();
  return (
    <span className="flex items-center gap-2">
      {retry.isError ? (
        <span role="alert" title={retry.error.message} className="text-xs text-danger">
          Retry failed
        </span>
      ) : null}
      <Button
        variant="outline"
        size="xs"
        disabled={retry.isPending}
        onClick={() => retry.mutate(documentId)}
      >
        {retry.isPending ? (
          <Spinner aria-hidden="true" />
        ) : (
          <HugeiconsIcon icon={RefreshIcon} strokeWidth={1.75} />
        )}
        Retry
      </Button>
    </span>
  );
}
