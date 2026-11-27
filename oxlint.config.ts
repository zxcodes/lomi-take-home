import { defineConfig } from "oxlint";
import {
  REACT_COMPILER_RULES,
  RECOMMENDED_RULES,
  TANSTACK_QUERY_RULES,
  TANSTACK_START_RULES,
} from "oxlint-plugin-react-doctor";

export default defineConfig({
  // Type-aware rules and TypeScript's own diagnostics run on tsrs in this one pass, at about
  // the cost of the JS plugins. Diagnostics cover whole programs, so ignored generated files
  // are still type-checked.
  options: { typeAware: true, typeCheck: true },
  categories: {
    correctness: "error",
    perf: "error",
    suspicious: "error",
  },
  rules: {
    ...RECOMMENDED_RULES,
    ...TANSTACK_START_RULES,
    ...TANSTACK_QUERY_RULES,
    ...REACT_COMPILER_RULES,
    "anti-slop/no-chained-type-assertions": "error",
    "anti-slop/no-conditional-empty-object-spread": "error",
    "anti-slop/no-known-value-widening": "error",
    "anti-slop/no-module-mocking": "error",
    "anti-slop/no-object-parameters": "error",
    "anti-slop/no-reflect-apply": "error",
    "anti-slop/no-reflect-get": "error",
    "anti-slop/no-runtime-typeof": ["error", { allowInTypeGuards: true }],
    "anti-slop/no-shape-in-symbol-names": "off",
    "anti-slop/no-unknown-parameters": "error",
    "anti-slop/no-unknown-returns": "error",
    "anti-slop/no-unknown-type-aliases": "error",
    "anti-slop/no-unsafe-dictionary-type": "error",
    "anti-slop/no-widen-then-assert": "error",
    "anti-slop/require-safety-comment-for-type-assertion": "error",
    "doc-review-design/no-lint-suppression": "error",
    // Ordered awaits are deliberate: transactions share one connection and lock order, and
    // retries and migrations must run one at a time.
    "eslint/no-await-in-loop": "off",
    "react-doctor/async-await-in-loop": "off",
    "oxc/no-map-spread": "off",
    // Type-aware duplicates: TypeScript checks every return against its declared type, and
    // this rule misreads exhaustive switches over unions as missing returns.
    "typescript/consistent-return": "off",
    // Assertions are governed by anti-slop/require-safety-comment-for-type-assertion: each
    // narrowing assertion carries the SAFETY reason a type guard cannot express.
    "typescript/no-unsafe-type-assertion": "off",
    "unicorn/no-array-sort": "off",
  },
  jsPlugins: [
    { name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
    { name: "doc-review-design", specifier: "./tools/oxlint/doc-review-design.ts" },
    "@shadcn/lint",
    "oxlint-tailwindcss",
    { name: "react-doctor", specifier: "oxlint-plugin-react-doctor" },
    { name: "react-hooks-js", specifier: "eslint-plugin-react-hooks" },
  ],
  settings: {
    "react-doctor": { capabilities: ["react-compiler"] },
    tailwindcss: { entryPoint: "apps/web/app/styles.css" },
  },
  overrides: [
    {
      // Tests narrow fixtures in place and replace modules at their I/O seams; these rules stay
      // strict in production code only.
      files: ["**/test/**/*.{ts,tsx}", "**/*.test.{ts,tsx}"],
      rules: {
        "anti-slop/no-chained-type-assertions": "off",
        "anti-slop/no-module-mocking": "off",
        "anti-slop/no-reflect-get": "off",
        // Redaction tests need credential-shaped fixtures; tests never ship to a client.
        "react-doctor/no-secrets-in-client-code": "off",
      },
    },
    {
      files: ["apps/web/app/**/*.{ts,tsx}"],
      rules: {
        "doc-review-design/classes": "error",
        "doc-review-design/icons": "error",
        "doc-review-design/copy": "error",
        "shadcn/no-raw-colors": "error",
        "shadcn/no-arbitrary-values": ["error", { allow: ["layout", "motion"] }],
        "shadcn/no-inline-styles": "error",
        "shadcn/no-unknown-classes": "error",
        "shadcn/require-static-classes": "error",
        "shadcn/no-restyle": ["error", { allow: ["layout"] }],
        "tailwindcss/enforce-canonical": "error",
        "tailwindcss/enforce-negative-arbitrary-values": "error",
        "tailwindcss/no-contradicting-variants": "error",
        "tailwindcss/no-deprecated-classes": "error",
        "tailwindcss/no-duplicate-classes": "error",
        "tailwindcss/no-dynamic-classes": "error",
        "tailwindcss/no-unknown-classes": "error",
        "tailwindcss/no-unnecessary-arbitrary-value": "error",
        "tailwindcss/no-unnecessary-whitespace": "error",
      },
    },
    {
      // Repository methods run inside transactions on one connection: statements are ordered
      // for lock order and visibility, so "independent" awaits must stay sequential.
      files: ["packages/database/src/**/*.ts"],
      rules: { "react-doctor/server-sequential-independent-await": "off" },
    },
    {
      // TanStack Start splits each route's components into their own modules with their own
      // hot reload; a route file exporting only `Route` is the framework's pattern.
      files: ["apps/web/app/routes/**/*.tsx"],
      rules: { "react-doctor/only-export-components": "off" },
    },
    {
      // shadcn primitives are the components that own appearance: they style themselves.
      files: ["apps/web/app/components/ui/**/*.tsx"],
      rules: {
        "shadcn/no-restyle": "off",
        "shadcn/no-arbitrary-values": "off",
        "shadcn/require-static-classes": "off",
      },
    },
  ],
  ignorePatterns: [
    "**/routeTree.gen.ts",
    "**/.output/**",
    "**/dist/**",
    "**/.tsbuild/**",
    "packages/database/src/queries/generated/**",
  ],
});
