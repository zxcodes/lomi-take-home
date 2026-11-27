import { createFileRoute } from "@tanstack/react-router";

import { methodNotAllowed, respond } from "@/server/api-error.server";
import { uploadVersion } from "@/server/uploads.server";

export const Route = createFileRoute("/documents/$documentId/versions")({
  server: {
    handlers: {
      ANY: methodNotAllowed("POST"),
      // 202: the new version is current and queued; an unfinished older one is superseded.
      POST: ({ request, params }) =>
        respond(async () =>
          Response.json(await uploadVersion(request, params.documentId), { status: 202 }),
        ),
    },
  },
});
