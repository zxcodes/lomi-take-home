import type { ValueView } from "@doc-review/protocol/api";
import {
  ArrowTurnBackwardIcon,
  CheckmarkCircle02Icon,
  DashedLineCircleIcon,
  GitCompareIcon,
  PencilEdit02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Badge } from "@/components/ui/badge";

import type { RowState } from "./review-model";

const GLYPH_CLASS = {
  approved: "size-4 justify-self-center text-success",
  corrected: "size-4 justify-self-center text-ready",
  carried: "size-4 justify-self-center text-info",
  gap: "size-4 justify-self-center text-warning",
  changed: "size-4 justify-self-center text-warning",
} as const;

const GLYPH_ICON = {
  approved: CheckmarkCircle02Icon,
  corrected: PencilEdit02Icon,
  carried: ArrowTurnBackwardIcon,
  gap: DashedLineCircleIcon,
  changed: GitCompareIcon,
} as const;

/** The 16px glyph that leads a field row. New values get a dot: nothing has happened yet. */
export function RowGlyph({ state }: { state: RowState }) {
  if (state === "new") {
    return (
      <span aria-hidden="true" className="size-1.5 justify-self-center rounded-full bg-pending" />
    );
  }
  return (
    <HugeiconsIcon
      icon={GLYPH_ICON[state]}
      strokeWidth={1.75}
      aria-hidden="true"
      className={GLYPH_CLASS[state]}
    />
  );
}

/** The trailing word of a field row. Only undecided states are filled. */
export function RowBadge({ state }: { state: RowState }) {
  switch (state) {
    case "carried":
      return <Badge tone="info">Carried over</Badge>;
    case "approved":
      return <Badge tone="success">Approved</Badge>;
    case "corrected":
      return <Badge tone="ready">Corrected</Badge>;
    case "gap":
      return (
        <Badge tone="warning" fill>
          Gap
        </Badge>
      );
    case "changed":
      return (
        <Badge tone="warning" fill>
          Changed
        </Badge>
      );
    case "new":
      return (
        <Badge tone="pending" fill>
          New
        </Badge>
      );
  }
}

/** The inspector's badge: the row's word with its glyph and, once decided, how. */
export function ReviewBadge({
  state,
  value,
  carriedFrom,
}: {
  state: RowState;
  value: ValueView;
  carriedFrom: number | null;
}) {
  switch (state) {
    case "carried":
      return (
        <Badge
          tone="info"
          title={`Review carried over from v${carriedFrom ?? ""}: the v${carriedFrom ?? ""} quote is still in this version's text and the value is equal`}
        >
          <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={1.75} />
          Carried over · {value.review.state}
        </Badge>
      );
    case "approved":
      return (
        <Badge tone="success">
          <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={1.75} />
          Approved
        </Badge>
      );
    case "corrected":
      return (
        <Badge tone="ready">
          <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={1.75} />
          Corrected
        </Badge>
      );
    case "gap":
      return (
        <Badge tone="warning">
          <HugeiconsIcon icon={DashedLineCircleIcon} strokeWidth={1.75} />
          Gap · pending
        </Badge>
      );
    case "changed":
      return (
        <Badge tone="warning">
          <HugeiconsIcon icon={GitCompareIcon} strokeWidth={1.75} />
          Changed · pending
        </Badge>
      );
    case "new":
      return (
        <Badge tone="pending">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          Pending
        </Badge>
      );
  }
}
