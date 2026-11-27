import { DocumentListQuery } from "@doc-review/protocol/api";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ApiFailure, methodNotAllowed, respond } from "@/server/api-error.server";
import { listDocumentSummaries } from "@/server/documents.server";
import { uploadDocument } from "@/server/uploads.server";

export const Route = createFileRoute("/documents")({
  server: {
    handlers: {
      ANY: methodNotAllowed("GET, POST"),
      GET: ({ request }) =>
        respond(async () => {
          const params = new URL(request.url).searchParams;
          const query = DocumentListQuery.safeParse(Object.fromEntries(params));
          if (!query.success) {
            throw new ApiFailure("invalid_request", z.prettifyError(query.error));
          }
          return Response.json(await listDocumentSummaries(query.data));
        }),
      // 202: the version is queued in Postgres; extraction happens later in the worker.
      POST: ({ request }) =>
        respond(async () => Response.json(await uploadDocument(request), { status: 202 })),
    },
  },
});
