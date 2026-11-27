import { type DocumentDetail, ReviewRequest } from "@doc-review/protocol/api";
import { useState } from "react";

import { nextToReview, orderValues } from "./review-model";
import { useReviewShortcuts } from "./use-review-shortcuts";
import { useReviewValue } from "./use-review-value";

/**
 * One reviewer's pass over one version. Selection, the open correction and its validation
 * message are the only local state; values, reviews and progress stay the detail query's.
 * The selection is kept by id, so it survives refreshes; a missing or stale id falls back to
 * the first row.
 */
export function useReviewSession(detail: DocumentDetail) {
  const { version } = detail;
  const order = orderValues(version.values);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const review = useReviewValue();

  const selected = order.all.find((value) => value.id === selectedId) ?? order.all[0];
  const readOnly = !version.isCurrent;
  const editing = selected !== undefined && editingId === selected.id;
  const saving = review.isPending;

  function select(valueId: string) {
    setSelectedId(valueId);
    setEditingId(null);
    setDraftError(null);
    review.reset();
  }

  function step(delta: 1 | -1) {
    if (selected === undefined) return;
    const at = order.all.indexOf(selected);
    const next = order.all[Math.min(order.all.length - 1, Math.max(0, at + delta))];
    if (next !== undefined && next.id !== selected.id) select(next.id);
  }

  function decide(request: ReviewRequest) {
    if (selected === undefined) return;
    const decidedId = selected.id;
    review.mutate(
      { valueId: decidedId, review: request },
      {
        // A decision moves on to the next value that still needs one.
        onSuccess: () => {
          setEditingId(null);
          const next = nextToReview(order, decidedId);
          if (next !== undefined) setSelectedId(next.id);
        },
      },
    );
  }

  function approve() {
    decide({ decision: "approved" });
  }

  function startCorrect() {
    if (selected !== undefined) setEditingId(selected.id);
  }

  function cancelCorrect() {
    setEditingId(null);
    setDraftError(null);
  }

  function submitCorrection(form: FormData) {
    const note = form.get("note");
    const parsed = ReviewRequest.safeParse({
      decision: "corrected",
      correctedValue: form.get("correctedValue"),
      note: note === "" || note === null ? undefined : note,
    });
    if (!parsed.success) {
      setDraftError("Enter the corrected value. A note, if given, needs text.");
      return;
    }
    setDraftError(null);
    decide(parsed.data);
  }

  const canDecide = selected !== undefined && !readOnly && !editing && !saving;
  useReviewShortcuts({
    next: () => step(1),
    previous: () => step(-1),
    approve: canDecide && selected.review.state === "pending" ? approve : null,
    correct: canDecide ? startCorrect : null,
    cancel: editing ? cancelCorrect : null,
  });

  return {
    order,
    selected,
    readOnly,
    editing,
    saving,
    writeError: review.isError ? review.error : null,
    draftError,
    select,
    step,
    approve,
    startCorrect,
    cancelCorrect,
    submitCorrection,
  };
}
