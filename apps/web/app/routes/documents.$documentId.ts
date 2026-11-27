import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ApiFailure, methodNotAllowed, respond } from "@/server/api-error.server";
import { getDocumentDetail } from "@/server/documents.server";

const VersionParam = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().positive())
  .optional();

export const Route = createFileRoute("/documents/$documentId")({
  server: {
    handlers: {
      ANY: methodNotAllowed("GET"),
      GET: ({ request, params }) =>
        respond(async () => {
          const raw = new URL(request.url).searchParams.get("version") ?? undefined;
          const version = VersionParam.safeParse(raw);
          if (!version.success) {
            throw new ApiFailure("invalid_request", "`version` must be a positive whole number.");
          }
          return Response.json(await getDocumentDetail(params.documentId, version.data));
        }),
    },
  },
});
