import { ReviewRequest } from "@doc-review/protocol/api";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { ApiFailure, methodNotAllowed, respond } from "@/server/api-error.server";
import { reviewValue } from "@/server/documents.server";

export const Route = createFileRoute("/values/$valueId/review")({
  server: {
    handlers: {
      ANY: methodNotAllowed("POST"),
      POST: ({ request, params }) =>
        respond(async () => {
          const body = await request.json().catch(() => {
            throw new ApiFailure("invalid_request", "Send the review as a JSON body.");
          });
          const review = ReviewRequest.safeParse(body);
          if (!review.success) {
            throw new ApiFailure("invalid_request", z.prettifyError(review.error));
          }
          return Response.json(await reviewValue(params.valueId, review.data));
        }),
    },
  },
});
