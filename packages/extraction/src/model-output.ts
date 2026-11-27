import { z } from "zod";

// The structured output the model is asked for. Plain shape only, so it converts to a JSON
// schema any structured-output API accepts: every key required, absence spelled as null.
// z.object, not z.strictObject: both emit `additionalProperties: false` for the API, but a
// stray key from a provider without strict decoding is dropped instead of failing the attempt.
export const ModelFieldOutput = z.object({
  field: z.string(),
  value: z.string().nullable(),
  quote: z.string().nullable(),
  reason: z.string().nullable(),
});
export type ModelFieldOutput = z.infer<typeof ModelFieldOutput>;

// Structured-output APIs require an object at the root, so the entries sit under `fields`.
export const ModelOutput = z.object({ fields: z.array(ModelFieldOutput) });
export type ModelOutput = z.infer<typeof ModelOutput>;
