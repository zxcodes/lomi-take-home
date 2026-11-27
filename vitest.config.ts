import { defineConfig } from "vitest/config";

// Packages run `vitest run --config ../../vitest.config.ts`: the root stays the package
// directory, so each package's turbo `test` task sees only its own tests.
export default defineConfig({
  test: {
    // Random file order flushes state one file leaves for the next.
    sequence: { shuffle: { files: true, tests: false } },
  },
});
