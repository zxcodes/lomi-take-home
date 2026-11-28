import { createFileRoute } from "@tanstack/react-router";

import { methodNotAllowed, respond } from "@/server/api-error.server";
import { approvePending } from "@/server/documents.server";

export const Route = createFileRoute("/documents/$documentId/approve")({
  server: {
    handlers: {
      ANY: methodNotAllowed("POST"),
      POST: ({ params }) =>
        respond(async () => Response.json(await approvePending(params.documentId))),
    },
  },
});
