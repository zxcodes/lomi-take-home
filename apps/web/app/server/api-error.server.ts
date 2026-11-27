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
    // Postgres cannot store or compare text with a NUL character (SQLSTATE 22021). That is the
    // caller's input, wherever it arrived (an id, a value, a note), not a server fault.
    if (error instanceof Error && "code" in error && error.code === "22021") {
      return errorResponse("invalid_request", "Text cannot contain NUL characters.");
    }
    console.error(
      JSON.stringify({
        event: "request_failed",
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return errorResponse("internal", "Something went wrong on the server. Try again.");
  }
}

/** For a route's `ANY` handler: a method the route does not serve is a 405, not a page. */
export function methodNotAllowed(allow: string): () => Response {
  return () => {
    const body: ApiError = { error: { code: "invalid_request", message: `Use ${allow}.` } };
    return Response.json(body, { status: 405, headers: { allow } });
  };
}
