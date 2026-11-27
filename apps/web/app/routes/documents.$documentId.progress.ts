import { createFileRoute } from "@tanstack/react-router";

import { respond } from "@/server/api-error.server";
import { getDocumentProgress } from "@/server/documents.server";

export const Route = createFileRoute("/documents/$documentId/progress")({
  server: {
    handlers: {
      GET: ({ params }) =>
        respond(async () => Response.json(await getDocumentProgress(params.documentId))),
    },
  },
});
