import { z } from "zod";

// The web server's whole configuration. Every variable is required: a missing one stops
// startup (see app/env.server.ts) instead of falling back to a default.
const ServerEnv = z.object({
  PORT: z.string().pipe(z.coerce.number<string>().int().min(1).max(65_535)),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
});
type ServerEnv = z.infer<typeof ServerEnv>;

let cached: ServerEnv | undefined;

/** Parses process.env once; throws a readable error naming every invalid variable. */
export function readServerEnv(): ServerEnv {
  if (cached !== undefined) return cached;
  const parsed = ServerEnv.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment:\n${z.prettifyError(parsed.error)}`);
  }
  cached = parsed.data;
  return cached;
}
