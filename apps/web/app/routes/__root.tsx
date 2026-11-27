import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";

import type { RouterContext } from "@/router";
import { getTheme } from "@/server/theme.functions";

import appCss from "../styles.css?url";

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { title: "Doc Review" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  // The stored theme choice; it changes only through the toggle, which updates the page itself.
  loader: () => getTheme(),
  staleTime: Infinity,
  component: Outlet,
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const theme = Route.useLoaderData();
  return (
    <html lang="en" data-theme={theme ?? undefined}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
