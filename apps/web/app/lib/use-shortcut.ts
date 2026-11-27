import { useEffect, useEffectEvent } from "react";

/**
 * Runs `action` when `key` is pressed on its own: not with a modifier, not while typing in a
 * field, and not while a dialog is open. Keys compare case-insensitively.
 */
export function useShortcut(key: string, action: () => void) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key.toLowerCase() !== key.toLowerCase()) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")
    ) {
      return;
    }
    if (document.querySelector('[role="dialog"]') !== null) return;
    event.preventDefault();
    action();
  });

  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
