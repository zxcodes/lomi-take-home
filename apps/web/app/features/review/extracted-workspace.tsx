import type { DocumentDetail, ValueView, VersionDetail } from "@doc-review/protocol/api";
import {
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  DashedLineCircleIcon,
  SquareLock02Icon,
  TextAlignLeftIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

import { ActionBar } from "./action-bar";
import { ApproveAllDialog } from "./approve-all-dialog";
import { DocumentText } from "./document-text";
import { FieldList } from "./field-list";
import { Inspector } from "./inspector";
import { ProgressMeter } from "./progress-meter";
import { rowState } from "./review-model";
import { useReviewSession } from "./use-review-session";
import { DocumentPane, PaneFoot, PaneHead, PaneStrip, ReviewPane, Split } from "./workspace-frame";

const TYPE_PHRASE = {
  invoice: "an invoice",
  lease: "a lease",
  market_report: "a market report",
} as const;

/** A version with values. Evidence on the left, decision on the right. */
export function ExtractedWorkspace({
  detail,
  refreshError,
  onRetryRefresh,
  onGoToCurrent,
  onChangeType,
}: {
  detail: DocumentDetail;
  refreshError: Error | null;
  onRetryRefresh: () => void;
  onGoToCurrent: () => void;
  onChangeType: () => void;
}) {
  const session = useReviewSession(detail);
  const { version } = detail;
  const { selected } = session;
  const [approveAllOpen, setApproveAllOpen] = useState(false);
  if (selected === undefined) return null;
  const pending = version.values.filter((value) => value.review.state === "pending");
  const approvable = pending.filter((value) => value.value !== null).length;

  return (
    <Split>
      <TextPane
        version={version}
        values={session.order.all}
        selected={selected}
        onSelect={session.select}
      />

      <ReviewPane>
        <ProgressHead
          version={version}
          approvable={session.readOnly ? 0 : approvable}
          onApproveAll={() => setApproveAllOpen(true)}
        />
        {session.readOnly ? (
          <PaneStrip icon={SquareLock02Icon} tone="info">
            Viewing v{version.version}, read-only. Evidence is located in v{version.version}'s own
            text.
          </PaneStrip>
        ) : null}
        {/* Not one field found usually means the wrong type, which only a type change fixes. */}
        {!session.readOnly && version.values.every((value) => value.value === null) ? (
          <PaneStrip icon={AlertCircleIcon} tone="warning">
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                No field was found. Is this {TYPE_PHRASE[version.type]}?
              </span>
              <Button variant="outline" size="xs" onClick={onChangeType}>
                Change type
              </Button>
            </span>
          </PaneStrip>
        ) : null}
        {refreshError === null ? null : (
          <PaneStrip icon={AlertCircleIcon} tone="danger">
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                Showing the last loaded values. Refreshing failed: {refreshError.message}
              </span>
              <Button variant="outline" size="xs" onClick={onRetryRefresh}>
                Refresh
              </Button>
            </span>
          </PaneStrip>
        )}
        <FieldList order={session.order} selectedId={selected.id} onSelect={session.select} />
        <div className="min-h-0 flex-1 overflow-auto">
          <Inspector
            key={selected.id}
            value={selected}
            state={rowState(selected)}
            version={version.version}
            parsedText={version.parsedText}
            carriedFrom={version.carriedFromVersion}
            editing={session.editing}
          />
        </div>
        {session.writeError === null ? null : (
          <PaneStrip icon={AlertCircleIcon} tone="danger">
            The review was not saved: {session.writeError.message}
          </PaneStrip>
        )}
        {session.draftError === null ? null : (
          <PaneStrip icon={AlertCircleIcon} tone="danger">
            {session.draftError}
          </PaneStrip>
        )}
        <PaneFoot>
          <ActionBar
            value={selected}
            order={session.order}
            readOnly={session.readOnly}
            editing={session.editing}
            saving={session.saving}
            currentVersion={detail.currentVersion}
            viewedVersion={version.version}
            onApprove={session.approve}
            onStartCorrect={session.startCorrect}
            onCancelCorrect={session.cancelCorrect}
            onSubmitCorrection={session.submitCorrection}
            onStep={session.step}
            onGoToCurrent={onGoToCurrent}
          />
        </PaneFoot>
        <ApproveAllDialog
          open={approveAllOpen}
          documentId={detail.id}
          values={approvable}
          gaps={pending.length - approvable}
          onClose={() => setApproveAllOpen(false)}
        />
      </ReviewPane>
    </Split>
  );
}

function TextPane({
  version,
  values,
  selected,
  onSelect,
}: {
  version: VersionDetail;
  values: readonly ValueView[];
  selected: ValueView;
  onSelect: (valueId: string) => void;
}) {
  return (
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
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.25">
            <span aria-hidden="true" className="size-2.5 rounded-mark bg-mark" />
            to review
          </span>
          <span className="inline-flex items-center gap-1.25">
            <span aria-hidden="true" className="size-2.5 rounded-mark bg-mark-reviewed" />
            reviewed
          </span>
        </span>
      </PaneHead>
      {selected.quoteSpan === null ? (
        <PaneStrip icon={DashedLineCircleIcon} tone="warning">
          <span className="font-mono tracking-normal">{selected.field}</span> has no passage in this
          text.
        </PaneStrip>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto max-split:max-h-80">
        {version.parsedText === null ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No parsed text</EmptyTitle>
              <EmptyDescription>This version has values but no stored text.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <DocumentText
            text={version.parsedText}
            values={values}
            selectedId={selected.id}
            onSelect={onSelect}
          />
        )}
      </div>
    </DocumentPane>
  );
}

/** `3 of 5 to review`, the meter, and what the reviewed ones are. */
function ProgressHead({
  version,
  approvable,
  onApproveAll,
}: {
  version: VersionDetail;
  approvable: number;
  onApproveAll: () => void;
}) {
  const { progress } = version;
  const breakdown = [
    progress.approved > 0 ? `${progress.approved} approved` : null,
    progress.corrected > 0 ? `${progress.corrected} corrected` : null,
    progress.carriedOver > 0
      ? `${progress.carriedOver} carried over from v${version.carriedFromVersion ?? ""}`
      : null,
  ].filter((part) => part !== null);
  return (
    <PaneHead>
      {progress.pending > 0 ? (
        <span className="text-sm font-strong whitespace-nowrap tabular-nums">
          {progress.pending} of {progress.total} to review
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-sm font-strong whitespace-nowrap text-success">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={1.75} className="size-4" />
          All {progress.total} reviewed
        </span>
      )}
      <ProgressMeter progress={progress} />
      <span className="min-w-0 flex-1 truncate text-ui text-muted-foreground">
        {breakdown.join(" · ")}
      </span>
      {approvable > 1 ? (
        <Button variant="outline" size="xs" onClick={onApproveAll}>
          Approve all
        </Button>
      ) : null}
    </PaneHead>
  );
}
