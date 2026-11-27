import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

import { routeTree } from "./routeTree.gen";

export interface RouterContext {
  queryClient: QueryClient;
}

export function getRouter() {
  // One client per request on the server and one per tab in the browser. A non-zero
  // staleTime keeps hydrated data from refetching on first render; refreshes invalidate keys.
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    // Loaders only delegate to Query; let Query decide what is fresh.
    defaultPreloadStaleTime: 0,
    // An uncached navigation shows the destination skeleton at once; a cached one resolves
    // before the timer fires. A shown skeleton stays long enough not to flicker.
    defaultPendingMs: 0,
    defaultPendingMinMs: 200,
  });
  // Also wraps the app in QueryClientProvider with this client.
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
