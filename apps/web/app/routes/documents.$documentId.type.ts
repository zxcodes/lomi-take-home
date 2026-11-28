import { ChangeTypeRequest } from "@doc-review/protocol/api";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ApiFailure, methodNotAllowed, respond } from "@/server/api-error.server";
import { changeType } from "@/server/documents.server";

export const Route = createFileRoute("/documents/$documentId/type")({
  server: {
    handlers: {
      ANY: methodNotAllowed("POST"),
      POST: ({ request, params }) =>
        respond(async () => {
          const body = await request.json().catch(() => {
            throw new ApiFailure("invalid_request", "Send the type change as a JSON body.");
          });
          const change = ChangeTypeRequest.safeParse(body);
          if (!change.success) {
            throw new ApiFailure("invalid_request", z.prettifyError(change.error));
          }
          return Response.json(await changeType(params.documentId, change.data), { status: 202 });
        }),
    },
  },
});
