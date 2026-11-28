import type { ValueView } from "@doc-review/protocol/api";
import { useEffect, useRef } from "react";

import { type ReviewOrder, rowState, shownValue } from "./review-model";
import { RowBadge, RowGlyph } from "./row-state";

/**
 * Every value as a uniform 48px row, grouped "To review" then "Reviewed". The order here is
 * the keyboard order. Moving the selection with the keyboard moves focus with it when focus
 * is already in the list, and the selected row scrolls into view when it is off screen.
 */
export function FieldList({
  order,
  selectedId,
  onSelect,
}: {
  order: ReviewOrder;
  selectedId: string | null;
  onSelect: (valueId: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLButtonElement>('[aria-current="true"]');
    if (!list || !row) return;
    if (list.contains(document.activeElement) && document.activeElement !== row) row.focus();
    row.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <div
      ref={listRef}
      className="shrink-0 overflow-auto border-b border-border px-2 pt-1.5 pb-2 split:max-h-[46%]"
    >
      {order.toReview.length > 0 ? (
        <FieldGroup
          label="To review"
          values={order.toReview}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      ) : null}
      {order.reviewed.length > 0 ? (
        <FieldGroup
          label="Reviewed"
          values={order.reviewed}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      ) : null}
    </div>
  );
}

function FieldGroup({
  label,
  values,
  selectedId,
  onSelect,
}: {
  label: string;
  values: readonly ValueView[];
  selectedId: string | null;
  onSelect: (valueId: string) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5 px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
        {label}
        <span className="text-faint-foreground tabular-nums">{values.length}</span>
      </div>
      {values.map((value) => (
        <FieldRow
          key={value.id}
          value={value}
          selected={value.id === selectedId}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

function FieldRow({
  value,
  selected,
  onSelect,
}: {
  value: ValueView;
  selected: boolean;
  onSelect: (valueId: string) => void;
}) {
  const state = rowState(value);
  return (
    <button
      type="button"
      aria-current={selected}
      data-field={value.field}
      onClick={() => onSelect(value.id)}
      className="grid h-12 w-full cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 text-left transition-colors duration-150 ease-out not-aria-current:hover:bg-foreground/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-current:bg-plate aria-current:shadow-plate"
    >
      <RowGlyph state={state} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-mono text-name tracking-normal text-muted-foreground">
          {value.field}
        </span>
        <span className="truncate font-mono text-ui font-strong tracking-normal">
          <RowValue value={value} changed={state === "changed"} />
        </span>
      </span>
      <RowBadge state={state} />
    </button>
  );
}

function RowValue({ value, changed }: { value: ValueView; changed: boolean }) {
  const shown = shownValue(value);
  if (shown === null) return <span className="text-warning">No value</span>;
  if (changed && value.previous?.value) {
    return (
      <>
        <s className="font-book text-faint-foreground">{value.previous.value}</s>{" "}
        <span className="text-faint-foreground">→</span> {shown}
      </>
    );
  }
  return shown;
}
