import { isQuoteInText } from "./evidence.ts";
import { normaliseText } from "./normalise.ts";
import type { FieldResult } from "./validation.ts";

/** A reviewer's current decision on a value. */
export type Review =
  | { readonly decision: "approved"; readonly note: string | null }
  | {
      readonly decision: "corrected";
      readonly correctedValue: string;
      readonly note: string | null;
    };

/** A field of the previous extracted version, with its current review if it has one. */
export type PreviousField = { readonly result: FieldResult; readonly review: Review | null };

export type PendingCause =
  /** The previous version has no result for this field. */
  | "no_previous"
  /** The previous value was never reviewed, so there is nothing to carry. */
  | "unreviewed"
  /** One side is a gap: there is no evidence to compare. */
  | "gap"
  /** The previous quote is no longer in the new version's text. */
  | "quote_gone"
  /** The evidence is still there but the model now reads a different value. */
  | "value_changed";

export type CarryOverDecision =
  | {
      readonly field: string;
      readonly outcome: "carry";
      /** The review to copy onto the new value. */
      readonly review: Review;
      readonly previous: PreviousField;
    }
  | {
      readonly field: string;
      readonly outcome: "pending";
      readonly cause: PendingCause;
      /** Shown beside the new value so the reviewer sees what changed; null if none exists. */
      readonly previous: PreviousField | null;
    };

// Values compare in the same normalised form as evidence: whitespace or encoding noise in the
// model's answer is not a change, but case, punctuation and format are. A false "changed" costs
// the reviewer one click; a false "unchanged" carries an approval to a value nobody checked.
function sameValue(previous: string, next: string): boolean {
  return normaliseText(previous) === normaliseText(next);
}

function decide(
  previous: PreviousField | undefined,
  next: FieldResult,
  nextText: string,
): CarryOverDecision {
  const pending = (cause: PendingCause): CarryOverDecision => ({
    field: next.field,
    outcome: "pending",
    cause,
    previous: previous ?? null,
  });
  if (previous === undefined) return pending("no_previous");
  if (previous.review === null) return pending("unreviewed");
  if (previous.result.value === null || next.value === null) return pending("gap");
  // The anchor is the old quote searched in the new text, not the old quote compared with the
  // new one. The new quote is another model output: the model may quote a different but equally
  // valid passage on each run, so comparing quotes would compare two LLM outputs and send
  // unchanged fields back to pending. Whether the previous evidence still exists in the new
  // document is a deterministic check against the document itself, unaffected by text that
  // moved, reflowed or was added around it.
  if (!isQuoteInText(nextText, previous.result.quote)) return pending("quote_gone");
  // Compared with the previous extracted value, not a correction: the question is whether the
  // document still says what the reviewer looked at.
  if (!sameValue(previous.result.value, next.value)) return pending("value_changed");
  return { field: next.field, outcome: "carry", review: previous.review, previous };
}

/**
 * For each validated result of a new version, whether the previous version's review carries
 * over. `previous` holds the latest extracted version's results, one per field; `nextText` is the
 * new version's parsed text. A review carries only if the previous quote is still in the new text
 * and the new value equals the previous value; everything else is pending.
 */
export function decideCarryOver(
  previous: readonly PreviousField[],
  next: readonly FieldResult[],
  nextText: string,
): CarryOverDecision[] {
  const byField = new Map(previous.map((entry) => [entry.result.field, entry]));
  return next.map((result) => decide(byField.get(result.field), result, nextText));
}
