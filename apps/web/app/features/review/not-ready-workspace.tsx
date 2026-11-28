import type { DocumentDetail } from "@doc-review/protocol/api";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import {
  AlertCircleIcon,
  Layers01Icon,
  RefreshIcon,
  TextAlignLeftIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Alert, AlertContent, AlertDescription, AlertDot, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  DOCUMENT_TYPE_LABEL,
  formatTimestamp,
  MAX_ATTEMPTS,
} from "@/features/documents/document-labels";
import { useRetryExtraction } from "@/features/documents/use-retry-extraction";

import { DocumentPane, PaneFoot, PaneHead, PaneStrip, ReviewPane, Split } from "./workspace-frame";

/**
 * Queued, extracting, failed and superseded share the extracted frame: the status sits where
 * the values will be, and each expected field holds its row as a skeleton.
 */
export function NotReadyWorkspace({
  detail,
  onGoToCurrent,
}: {
  detail: DocumentDetail;
  onGoToCurrent: () => void;
}) {
  const { version } = detail;
  const fields = EXPECTED_FIELDS[version.type];
  const supersededBy =
    detail.versions.find((summary) => summary.version > version.version)?.version ?? null;
  // The superseded versions directly before this one: uploads that arrived before the one
  // ahead of them finished, so none of them has values.
  const before = detail.versions
    .filter((summary) => summary.version < version.version)
    .sort((left, right) => right.version - left.version);
  const firstKept = before.findIndex((summary) => summary.status !== "superseded");
  const skipped = (firstKept === -1 ? before : before.slice(0, firstKept)).map(
    (summary) => summary.version,
  );

  return (
    <Split>
      <DocumentPane>
        <PaneHead>
          <HugeiconsIcon
            icon={TextAlignLeftIcon}
            strokeWidth={1.75}
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className="text-sm font-strong">Parsed text</span>
          <span className="min-w-0 flex-1 truncate font-mono text-ui tracking-normal text-muted-foreground">
            {version.fileName}
          </span>
        </PaneHead>
        <div className="flex min-h-0 flex-1 overflow-auto max-split:max-h-80">
          {version.parsedText === null ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>
                  {version.status === "failed" || version.status === "superseded"
                    ? "No parsed text"
                    : "No parsed text yet"}
                </EmptyTitle>
                <EmptyDescription>{emptyTextReason(detail)}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <pre className="m-0 px-4.5 pt-4 pb-6 font-mono text-code leading-5.5 tracking-normal wrap-anywhere whitespace-pre-wrap">
              {version.parsedText}
            </pre>
          )}
        </div>
      </DocumentPane>

      <ReviewPane>
        <PaneHead>
          <span className="text-sm font-strong">{fields.length} fields</span>
          <span className="text-ui text-muted-foreground">
            for {DOCUMENT_TYPE_LABEL[version.type].toLowerCase()} documents
          </span>
        </PaneHead>
        {skipped.length === 0 ? null : (
          <PaneStrip icon={Layers01Icon} tone="pending">
            {skipped.length === 1
              ? `v${skipped[0]} was superseded before it finished and has no values.`
              : `v${skipped.at(-1)} to v${skipped[0]} were superseded before they finished and have no values.`}
          </PaneStrip>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="border-b border-border p-4">
            <StatusNotice detail={detail} supersededBy={supersededBy} />
          </div>
          <div aria-hidden="true" className="px-2 py-1.5">
            {fields.map(({ field }) => (
              <div
                key={field}
                className="grid h-12 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2.5 px-2"
              >
                <span className="size-1.5 justify-self-center rounded-full bg-faint-foreground" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="truncate font-mono text-name tracking-normal text-muted-foreground">
                    {field}
                  </span>
                  <Skeleton />
                </span>
                <span />
              </div>
            ))}
          </div>
        </div>
        <PaneFoot>
          <StatusFoot detail={detail} onGoToCurrent={onGoToCurrent} />
        </PaneFoot>
      </ReviewPane>
    </Split>
  );
}

function emptyTextReason({ version }: DocumentDetail): string {
  switch (version.status) {
    case "queued":
      return "The worker parses the PDF when extraction starts.";
    case "extracting":
      return "Parsing and extraction are running.";
    case "failed":
      return "No attempt stored parsed text for this version.";
    case "superseded":
      return `v${version.version} was cancelled before it was parsed.`;
    case "extracted":
      return "This version has no stored text.";
  }
}

function StatusNotice({
  detail,
  supersededBy,
}: {
  detail: DocumentDetail;
  supersededBy: number | null;
}) {
  const { version } = detail;
  switch (version.status) {
    case "queued":
      return (
        <Alert tone="pending">
          <AlertDot />
          <AlertContent>
            <AlertTitle>Queued</AlertTitle>
            <AlertDescription>
              Uploaded {formatTimestamp(version.createdAt)}. Waiting for a worker.
            </AlertDescription>
          </AlertContent>
        </Alert>
      );
    case "extracting":
      return (
        <Alert tone="working">
          <Spinner aria-hidden="true" />
          <AlertContent>
            <AlertTitle>Extracting</AlertTitle>
            <AlertDescription>
              Attempt {Math.max(1, version.attempts)} of {MAX_ATTEMPTS}.
            </AlertDescription>
          </AlertContent>
        </Alert>
      );
    case "failed":
      return (
        <Alert tone="danger">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.75} />
          <AlertContent>
            <AlertTitle>Extraction failed</AlertTitle>
            <AlertDescription>
              {version.failureReason ?? "The extraction failed without a stored reason."}
            </AlertDescription>
          </AlertContent>
        </Alert>
      );
    case "superseded": {
      const next = supersededBy ?? detail.currentVersion;
      return (
        <Alert tone="pending">
          <HugeiconsIcon icon={Layers01Icon} strokeWidth={1.75} />
          <AlertContent>
            <AlertTitle>Superseded by v{next}</AlertTitle>
            <AlertDescription>
              v{next} arrived while v{version.version} was extracting. The v{version.version}{" "}
              attempt was cancelled; its late result cannot touch v{next}. v{version.version} has no
              values.
            </AlertDescription>
          </AlertContent>
        </Alert>
      );
    }
    case "extracted":
      return (
        <Alert tone="none">
          <AlertDot />
          <AlertContent>
            <AlertTitle>No values</AlertTitle>
            <AlertDescription>This version was extracted without any values.</AlertDescription>
          </AlertContent>
        </Alert>
      );
  }
}

function StatusFoot({
  detail,
  onGoToCurrent,
}: {
  detail: DocumentDetail;
  onGoToCurrent: () => void;
}) {
  const { version } = detail;
  if (!version.isCurrent) {
    return (
      <Button variant="outline" onClick={onGoToCurrent}>
        Go to v{detail.currentVersion}
      </Button>
    );
  }
  switch (version.status) {
    case "queued":
      return (
        <span className="text-ui text-muted-foreground">
          Values appear here when extraction finishes. This page checks every few seconds.
        </span>
      );
    case "extracting":
      return (
        <span className="text-ui text-muted-foreground">
          Values appear here when the attempt commits. This page checks every few seconds.
        </span>
      );
    case "failed":
      return <RetryFoot documentId={detail.id} />;
    case "superseded":
    case "extracted":
      return null;
  }
}

function RetryFoot({ documentId }: { documentId: string }) {
  const retry = useRetryExtraction();
  return (
    <>
      <Button disabled={retry.isPending} onClick={() => retry.mutate(documentId)}>
        {retry.isPending ? (
          <Spinner aria-hidden="true" />
        ) : (
          <HugeiconsIcon icon={RefreshIcon} strokeWidth={1.75} />
        )}
        Retry extraction
      </Button>
      {retry.isError ? (
        <span role="alert" className="min-w-0 truncate text-ui text-danger">
          Retry failed: {retry.error.message}
        </span>
      ) : (
        <span className="min-w-0 truncate text-ui text-muted-foreground">
          No values were stored for this version.
        </span>
      )}
    </>
  );
}
