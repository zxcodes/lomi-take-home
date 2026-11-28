import type { ReviewView, ValueView } from "@doc-review/protocol/api";

/**
 * What a row shows. Decided states first: a carried-over review is its own state until the
 * reviewer decides again. Undecided values are a gap, a change since the previous version, or
 * new.
 */
/** The correction inputs live in the inspector; the form that submits them is the action bar's. */
export const CORRECTION_FORM_ID = "correction-form";

export type RowState = "approved" | "corrected" | "carried" | "gap" | "changed" | "new";

// Display only: the same whitespace-collapsed NFKC form the evidence check uses, so a quote
// that differs only in line breaks still reads as the same passage.
export function collapseText(text: string): string {
  return text.normalize("NFKC").replaceAll(/\s+/gu, " ").trim();
}

export function sameText(left: string | null, right: string | null): boolean {
  if (left === null || right === null) return left === right;
  return collapseText(left) === collapseText(right);
}

/** True when `quote` appears in `text` after collapsing whitespace on both sides. */
export function quoteInText(quote: string, text: string | null): boolean {
  return text !== null && collapseText(text).includes(collapseText(quote));
}

/**
 * An undecided value whose previous version read differently. The API sends `previous` for
 * every field that existed before, including ones that only stayed pending because nobody had
 * reviewed them; those are not changes.
 */
function isChanged(value: ValueView): boolean {
  if (value.review.state !== "pending" || value.previous === null) return false;
  return (
    !sameText(value.previous.value, value.value) || !sameText(value.previous.quote, value.quote)
  );
}

export function rowState(value: ValueView): RowState {
  if (value.review.state !== "pending") {
    return value.review.carriedOver ? "carried" : value.review.state;
  }
  if (value.value === null) return "gap";
  if (isChanged(value)) return "changed";
  return "new";
}

/** The value a reviewer would read as current: the correction if there is one. */
export function shownValue(value: ValueView): string | null {
  return value.review.state === "corrected" ? value.review.correctedValue : value.value;
}

export type ReviewOrder = {
  /** Undecided: changed first, then gaps, then new, each in expected-field order. */
  readonly toReview: readonly ValueView[];
  readonly reviewed: readonly ValueView[];
  /** Display order, which is also keyboard order. */
  readonly all: readonly ValueView[];
};

function urgency(value: ValueView): number {
  if (isChanged(value)) return 0;
  if (value.value === null) return 1;
  return 2;
}

export function orderValues(values: readonly ValueView[]): ReviewOrder {
  const toReview = values
    .filter((value) => value.review.state === "pending")
    .sort((left, right) => urgency(left) - urgency(right));
  const reviewed = values.filter((value) => value.review.state !== "pending");
  return { toReview, reviewed, all: [...toReview, ...reviewed] };
}

/** After deciding `decidedId`, the next value that still needs a decision, if any. */
export function nextToReview(order: ReviewOrder, decidedId: string): ValueView | undefined {
  return order.toReview.find((value) => value.id !== decidedId);
}

/** `approved`, `corrected to X`, or `not reviewed`, for the previous version's review. */
export function describeReview(review: ReviewView): string {
  switch (review.state) {
    case "approved":
      return "approved";
    case "corrected":
      return `corrected to ${review.correctedValue ?? ""}`;
    case "pending":
      return "not reviewed";
  }
}
