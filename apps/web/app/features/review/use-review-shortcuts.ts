import { useEffect, useEffectEvent } from "react";

/** A shortcut is null when its action is unavailable for the selected value. */
type ReviewShortcuts = {
  readonly next: () => void;
  readonly previous: () => void;
  readonly approve: (() => void) | null;
  readonly correct: (() => void) | null;
  readonly cancel: (() => void) | null;
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") !==
      null
  );
}

/**
 * A approves, C corrects, J/K or the arrow keys move, Esc cancels a correction. Nothing fires
 * with a modifier held or while a dialog is open; only Esc fires while typing, so a draft can
 * be abandoned without reaching for the mouse.
 */
export function useReviewShortcuts(shortcuts: ReviewShortcuts) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector('[role="dialog"]') !== null) return;
    if (event.key === "Escape") {
      if (shortcuts.cancel === null) return;
      event.preventDefault();
      shortcuts.cancel();
      return;
    }
    if (isTyping(event.target)) return;
    const action = actionFor(event.key, shortcuts);
    if (action === null) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

function actionFor(key: string, shortcuts: ReviewShortcuts): (() => void) | null {
  switch (key) {
    case "j":
    case "J":
    case "ArrowDown":
      return shortcuts.next;
    case "k":
    case "K":
    case "ArrowUp":
      return shortcuts.previous;
    case "a":
    case "A":
      return shortcuts.approve;
    case "c":
    case "C":
      return shortcuts.correct;
    default:
      return null;
  }
}
