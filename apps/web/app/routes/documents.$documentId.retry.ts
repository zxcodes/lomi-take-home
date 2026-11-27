import { createFileRoute } from "@tanstack/react-router";

import { respond } from "@/server/api-error.server";
import { retryExtraction } from "@/server/documents.server";

export const Route = createFileRoute("/documents/$documentId/retry")({
  server: {
    handlers: {
      POST: ({ params }) =>
        respond(async () =>
          Response.json(await retryExtraction(params.documentId), { status: 202 }),
        ),
    },
  },
});
