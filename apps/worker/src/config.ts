import { z } from "zod";

const DatabaseUrl = z.url({
  protocol: /^postgres(?:ql)?$/u,
  error: "expected a postgres:// URL",
});

const WorkerConfig = z.object({
  DATABASE_URL: DatabaseUrl,
  REDIS_URL: z.url({ protocol: /^rediss?$/u, error: "expected a redis:// URL" }),
  OPENROUTER_API_KEY: z.string().trim().min(1, "set an OpenRouter API key"),
  EXTRACTION_MODEL: z.string().trim().min(1, "set an OpenRouter model id"),
});
type WorkerConfig = z.infer<typeof WorkerConfig>;

// The seed writes Postgres only: it needs neither Redis nor the model.
const SeedConfig = z.object({ DATABASE_URL: DatabaseUrl });
type SeedConfig = z.infer<typeof SeedConfig>;

function parseEnvironment<T>(schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export function readWorkerConfig(): WorkerConfig {
  return parseEnvironment(WorkerConfig);
}

export function readSeedConfig(): SeedConfig {
  return parseEnvironment(SeedConfig);
}
