import { definePlugin } from "nitro";
import { z } from "zod";

const ServerEnv = z.object({
  PORT: z.string().pipe(z.coerce.number<string>().int().min(1).max(65_535)),
});

// A Nitro plugin, not an app import: Nitro loads the app on the first request but runs its
// plugins before it listens, so a missing variable stops startup. Nitro listens on PORT itself.
export default definePlugin(() => {
  const parsed = ServerEnv.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid server environment:\n${z.prettifyError(parsed.error)}`);
  }
});
