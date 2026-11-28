import type { ValueView } from "@doc-review/protocol/api";
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  CheckmarkCircle02Icon,
  PencilEdit02Icon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";

import { CORRECTION_FORM_ID, type ReviewOrder } from "./review-model";

/**
 * The one place decisions are made. The left edge always holds the primary action for the
 * selected value; the right edge holds position and navigation. Labels never change while a
 * write is in flight: the button disables and its glyph becomes a spinner.
 */
export function ActionBar({
  value,
  order,
  readOnly,
  editing,
  saving,
  currentVersion,
  viewedVersion,
  onApprove,
  onStartCorrect,
  onCancelCorrect,
  onSubmitCorrection,
  onStep,
  onGoToCurrent,
}: {
  value: ValueView;
  order: ReviewOrder;
  readOnly: boolean;
  editing: boolean;
  saving: boolean;
  currentVersion: number;
  viewedVersion: number;
  onApprove: () => void;
  onStartCorrect: () => void;
  onCancelCorrect: () => void;
  onSubmitCorrection: (form: FormData) => void;
  onStep: (delta: 1 | -1) => void;
  onGoToCurrent: () => void;
}) {
  return (
    <>
      <Decisions
        value={value}
        readOnly={readOnly}
        editing={editing}
        saving={saving}
        currentVersion={currentVersion}
        viewedVersion={viewedVersion}
        onApprove={onApprove}
        onStartCorrect={onStartCorrect}
        onCancelCorrect={onCancelCorrect}
        onSubmitCorrection={onSubmitCorrection}
        onGoToCurrent={onGoToCurrent}
      />
      <span className="flex-1" />
      <Position value={value} order={order} onStep={onStep} />
    </>
  );
}

function Decisions({
  value,
  readOnly,
  editing,
  saving,
  currentVersion,
  viewedVersion,
  onApprove,
  onStartCorrect,
  onCancelCorrect,
  onSubmitCorrection,
  onGoToCurrent,
}: {
  value: ValueView;
  readOnly: boolean;
  editing: boolean;
  saving: boolean;
  currentVersion: number;
  viewedVersion: number;
  onApprove: () => void;
  onStartCorrect: () => void;
  onCancelCorrect: () => void;
  onSubmitCorrection: (form: FormData) => void;
  onGoToCurrent: () => void;
}) {
  if (readOnly) {
    return (
      <>
        <span className="flex items-center gap-2 text-ui text-muted-foreground">
          <HugeiconsIcon icon={SquareLock02Icon} strokeWidth={1.75} className="size-4" />v
          {viewedVersion} is read-only
        </span>
        <Button variant="outline" size="sm" onClick={onGoToCurrent}>
          Go to v{currentVersion}
        </Button>
      </>
    );
  }

  if (editing) {
    return (
      <form
        id={CORRECTION_FORM_ID}
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmitCorrection(new FormData(event.currentTarget));
        }}
      >
        <Button type="submit" disabled={saving}>
          {saving ? <Spinner aria-hidden="true" /> : null}
          Save correction <Kbd>↵</Kbd>
        </Button>
        <Button type="button" variant="ghost" onClick={onCancelCorrect}>
          Cancel <Kbd>Esc</Kbd>
        </Button>
      </form>
    );
  }

  const gap = value.value === null;
  const correctLabel = gap ? "Enter value" : "Correct";
  const decisionGlyph = (icon: typeof CheckmarkCircle02Icon) =>
    saving ? <Spinner aria-hidden="true" /> : <HugeiconsIcon icon={icon} strokeWidth={1.75} />;

  if (value.review.state === "pending") {
    return (
      <>
        <Button disabled={saving} onClick={onApprove}>
          {decisionGlyph(CheckmarkCircle02Icon)}
          {gap ? "Confirm no value" : "Approve"} <Kbd>A</Kbd>
        </Button>
        <Button variant="outline" disabled={saving} onClick={onStartCorrect}>
          <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} />
          {correctLabel} <Kbd>C</Kbd>
        </Button>
      </>
    );
  }

  if (value.review.state === "corrected") {
    return (
      <>
        <Button variant="outline" disabled={saving} onClick={onStartCorrect}>
          <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} />
          Edit correction <Kbd>C</Kbd>
        </Button>
        <Button variant="ghost" disabled={saving} onClick={onApprove}>
          {saving ? <Spinner aria-hidden="true" /> : null}
          {gap ? "Confirm no value instead" : "Approve extracted instead"}
        </Button>
      </>
    );
  }

  return (
    <Button variant="outline" disabled={saving} onClick={onStartCorrect}>
      <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} />
      {correctLabel} <Kbd>C</Kbd>
    </Button>
  );
}

function Position({
  value,
  order,
  onStep,
}: {
  value: ValueView;
  order: ReviewOrder;
  onStep: (delta: 1 | -1) => void;
}) {
  const at = order.all.findIndex((candidate) => candidate.id === value.id);
  return (
    <>
      {/* The arrow keys move the selection; without this nothing on screen says so. */}
      <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground max-split:hidden">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd>
        move
      </span>
      <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
        {order.toReview.length > 0 ? `${order.toReview.length} to review` : "All reviewed"}
        <span aria-hidden="true" className="text-faint-foreground">
          ·
        </span>
        {at + 1} of {order.all.length}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        title="Previous value (K)"
        aria-label="Previous value"
        aria-keyshortcuts="K ArrowUp"
        disabled={at <= 0}
        onClick={() => onStep(-1)}
      >
        <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={1.75} />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        title="Next value (J)"
        aria-label="Next value"
        aria-keyshortcuts="J ArrowDown"
        disabled={at === order.all.length - 1}
        onClick={() => onStep(1)}
      >
        <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={1.75} />
      </Button>
    </>
  );
}
