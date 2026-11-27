import { createFileRoute } from "@tanstack/react-router";

import { methodNotAllowed, respond } from "@/server/api-error.server";
import { getDocumentProgress } from "@/server/documents.server";

export const Route = createFileRoute("/documents/$documentId/progress")({
  server: {
    handlers: {
      ANY: methodNotAllowed("GET"),
      GET: ({ params }) =>
        respond(async () => Response.json(await getDocumentProgress(params.documentId))),
    },
  },
});
