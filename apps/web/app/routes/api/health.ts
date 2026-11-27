import { createFileRoute } from "@tanstack/react-router";

// Liveness only: it must keep answering while Postgres or Redis is down, so it touches neither.
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () => Response.json({ status: "ok" }),
    },
  },
});
