import { createFileRoute } from "@tanstack/react-router";

import { methodNotAllowed, respond } from "@/server/api-error.server";
import { listDocumentSummaries } from "@/server/documents.server";
import { uploadDocument } from "@/server/uploads.server";

export const Route = createFileRoute("/documents")({
  server: {
    handlers: {
      ANY: methodNotAllowed("GET, POST"),
      GET: () => respond(async () => Response.json(await listDocumentSummaries())),
      // 202: the version is queued in Postgres; extraction happens later in the worker.
      POST: ({ request }) =>
        respond(async () => Response.json(await uploadDocument(request), { status: 202 })),
    },
  },
});
