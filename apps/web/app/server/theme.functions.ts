import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";

import { THEME_COOKIE, type Theme } from "@/lib/theme";

/**
 * The reviewer's chosen theme, or null to follow the system. Read on the server so the first
 * paint already has the right theme and nothing flashes.
 */
export const getTheme = createServerFn({ method: "GET" }).handler((): Theme | null => {
  const stored = getCookie(THEME_COOKIE);
  return stored === "light" || stored === "dark" ? stored : null;
});
