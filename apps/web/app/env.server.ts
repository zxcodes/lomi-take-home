import { definePlugin } from "nitro";

import { readServerEnv } from "./server/config.server";

// A Nitro plugin, not an app import: Nitro loads the app on the first request but runs its
// plugins before it listens, so a missing variable stops startup. Nitro listens on PORT itself.
export default definePlugin(() => {
  readServerEnv();
});
