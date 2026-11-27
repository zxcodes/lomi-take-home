import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { strictPort: true },
  plugins: [
    tailwindcss(),
    tanstackStart({
      srcDirectory: "app",
      router: {
        codeSplittingOptions: {
          // Pending skeletons stay in each route's critical chunk: a split skeleton cannot
          // render until its own chunk arrives, so the click would sit on the old page.
          defaultBehavior: [["component"], ["errorComponent"], ["notFoundComponent"]],
        },
      },
    }),
    nitro({ plugins: ["./app/env.server.ts"] }),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
});
