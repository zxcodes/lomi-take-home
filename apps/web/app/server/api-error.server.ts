import type { ApiError } from "@doc-review/protocol/api";

type ApiErrorCode = ApiError["error"]["code"];

const STATUS = {
  invalid_request: 400,
  not_found: 404,
  conflict: 409,
  internal: 500,
} as const satisfies Record<ApiErrorCode, number>;

/** An expected failure with the contract's code; REST routes turn it into an ApiError body. */
export class ApiFailure extends Error {
  readonly code: ApiErrorCode;

  constructor(code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiFailure";
    this.code = code;
  }
}

function errorResponse(code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status: STATUS[code] });
}

/** Runs a REST handler; an ApiFailure becomes its status, anything else a logged 500. */
export async function respond(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler();
  } catch (error) {
    if (error instanceof ApiFailure) return errorResponse(error.code, error.message);
    console.error(
      JSON.stringify({
        event: "request_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return errorResponse("internal", "Something went wrong on the server. Try again.");
  }
}
