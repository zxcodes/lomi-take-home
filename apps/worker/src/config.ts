import { z } from "zod";

const Config = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/u, error: "expected a postgres:// URL" }),
  REDIS_URL: z.url({ protocol: /^rediss?$/u, error: "expected a redis:// URL" }),
});
type Config = z.infer<typeof Config>;

export function readConfig(): Config {
  const parsed = Config.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
