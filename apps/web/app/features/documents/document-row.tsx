import type { DocumentSummary } from "@doc-review/protocol/api";
import { RefreshIcon, Upload04Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TableCell, TableRow, TableRowLink } from "@/components/ui/table";
import { ProgressMeter } from "@/features/review/progress-meter";

import {
  DOCUMENT_TYPE_LABEL,
  formatRelativeTime,
  formatTimestamp,
  MAX_ATTEMPTS,
} from "./document-labels";
import { useRetryExtraction } from "./use-retry-extraction";
import { VersionStatusBadge } from "./version-status-badge";

/**
 * One document: title over `Type · vN · file`, status, review progress, updated, action. The
 * title link covers the row; the action sits above it, so no button nests inside the link.
 */
export function DocumentRow({
  document,
  query,
  now,
  onUploadVersion,
}: {
  document: DocumentSummary;
  /** The committed search text, highlighted in the title and file name. */
  query: string | undefined;
  now: number;
  onUploadVersion: (documentId: string) => void;
}) {
  return (
    <TableRow>
      <TableCell>
        <TableRowLink>
          <Link to="/review/$documentId" params={{ documentId: document.id }}>
            <Highlight text={document.title} query={query} />
          </Link>
        </TableRowLink>
        <div className="truncate text-xs text-muted-foreground">
          {DOCUMENT_TYPE_LABEL[document.type]} · v{document.currentVersion} ·{" "}
          <span className="font-mono tracking-normal">
            <Highlight text={document.fileName} query={query} />
          </span>
        </div>
      </TableCell>
      <TableCell>
        <VersionStatusBadge status={document.status} />
      </TableCell>
      <TableCell>
        <ReviewCell document={document} />
      </TableCell>
      <TableCell>
        <time
          dateTime={document.updatedAt}
          title={formatTimestamp(document.updatedAt)}
          className="text-muted-foreground tabular-nums"
        >
          {formatRelativeTime(document.updatedAt, now)}
        </time>
      </TableCell>
      <TableCell className="text-right">
        <span className="relative z-10 inline-flex items-center">
          {document.status === "failed" ? (
            <RetryButton documentId={document.id} />
          ) : (
            <Button variant="ghost" size="xs" onClick={() => onUploadVersion(document.id)}>
              <HugeiconsIcon icon={Upload04Icon} strokeWidth={1.75} />
              New version
            </Button>
          )}
        </span>
      </TableCell>
    </TableRow>
  );
}

/** What the review column says for each status; extracted rows show the review progress. */
function ReviewCell({ document }: { document: DocumentSummary }) {
  switch (document.status) {
    case "failed": {
      const reason = document.failureReason ?? "Extraction failed without a stored reason.";
      return (
        <span title={reason} className="text-danger">
          {reason}
        </span>
      );
    }
    case "extracting":
      return (
        <span className="text-muted-foreground">
          Attempt {Math.max(1, document.attempts)} of {MAX_ATTEMPTS}
        </span>
      );
    case "queued":
      return <span className="text-muted-foreground">Waiting for a worker</span>;
    case "extracted":
      return <ReviewProgress document={document} />;
  }
}

function ReviewProgress({ document }: { document: DocumentSummary }) {
  const { total, pending, carriedOver, gaps } = document.progress;
  const hasExtra = carriedOver > 0 || gaps > 0;
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <ProgressMeter progress={document.progress} size="sm" />
      {pending === 0 ? (
        <span className="shrink-0 text-muted-foreground">All {total} reviewed</span>
      ) : (
        <span className="shrink-0 tabular-nums">
          <span className="font-strong">{pending}</span>{" "}
          <span className="text-muted-foreground">of {total} to review</span>
        </span>
      )}
      {hasExtra ? (
        <>
          <span aria-hidden="true" className="text-faint-foreground">
            ·
          </span>
          <span className="truncate">
            {carriedOver > 0 ? (
              <span className="text-muted-foreground">{carriedOver} carried over</span>
            ) : null}
            {carriedOver > 0 && gaps > 0 ? (
              <span className="text-faint-foreground"> · </span>
            ) : null}
            {gaps > 0 ? (
              <span className="text-warning">
                {gaps} {gaps === 1 ? "gap" : "gaps"}
              </span>
            ) : null}
          </span>
        </>
      ) : null}
    </span>
  );
}

/** Marks the first case-insensitive occurrence of the search text. */
function Highlight({ text, query }: { text: string; query: string | undefined }) {
  const start = query === undefined ? -1 : text.toLowerCase().indexOf(query.toLowerCase());
  if (query === undefined || start < 0) return text;
  const end = start + query.length;
  return (
    <>
      {text.slice(0, start)}
      <mark className="rounded-mark bg-warning/30 text-current">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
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
