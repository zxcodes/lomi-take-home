import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function toggleTheme() {
  const root = document.documentElement;
  const current: Theme =
    root.dataset.theme === "light" || root.dataset.theme === "dark"
      ? root.dataset.theme
      : globalThis.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const next: Theme = current === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

/**
 * Flips between light and dark. The choice lives on `<html data-theme>` and in a cookie the
 * server reads for the next request; until the first click the theme follows the system. The
 * icon is chosen by CSS, so the button needs no state and renders the same on the server.
 */
export function ThemeToggle() {
  return (
    <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={toggleTheme}>
      <HugeiconsIcon icon={Sun03Icon} strokeWidth={1.75} className="only-dark" />
      <HugeiconsIcon icon={Moon02Icon} strokeWidth={1.75} className="only-light" />
    </Button>
  );
}
