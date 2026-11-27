import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Parity: every machine generates with the same sqlc, so generated code never drifts by host.
const expectedVersion = "1.31.1";
const root = join(import.meta.dirname, "..");
const queriesDirectory = join(root, "packages/database/src/queries");
const generatedDirectory = join(queriesDirectory, "generated");

const version = spawnSync("sqlc", ["version"], { encoding: "utf8" });
const versionOutput = version.error ? "" : version.stdout.trim();
const versionMatch = /(?:^|\s)v?(\d+\.\d+\.\d+)(?:\s|$)/.exec(versionOutput);
if (version.status !== 0 || versionMatch?.[1] !== expectedVersion) {
  console.error(
    `sqlc ${expectedVersion} is required; found ${versionOutput || "no sqlc binary"}. ` +
      `Install sqlc ${expectedVersion} and run again.`,
  );
  process.exit(1);
}

const generatedFiles = () =>
  existsSync(generatedDirectory)
    ? readdirSync(generatedDirectory).filter((fileName) => fileName.endsWith(".ts"))
    : [];

const hasQueries =
  existsSync(queriesDirectory) &&
  readdirSync(queriesDirectory).some((fileName) => fileName.endsWith(".sql"));

if (!hasQueries) {
  for (const fileName of generatedFiles()) rmSync(join(generatedDirectory, fileName));
  process.exit(0);
}

const generate = spawnSync("sqlc", ["generate"], { cwd: root, stdio: "inherit" });
if (generate.status !== 0) process.exit(generate.status ?? 1);

for (const fileName of generatedFiles()) {
  const filePath = join(generatedDirectory, fileName);
  // sqlc never deletes output for a removed query file.
  if (
    fileName.endsWith("_sql.ts") &&
    !existsSync(join(queriesDirectory, fileName.replace(/_sql\.ts$/, ".sql")))
  ) {
    rmSync(filePath);
    continue;
  }
  const source = readFileSync(filePath, "utf8");
  const body = source
    // unsafe() opts out of preparation even when the client prepares by default.
    // Only parameterized generated queries opt in; scripts and DDL stay untouched.
    .replace(/sql\.unsafe\((\w+), \[([^\]]+)\]\)/g, "sql.unsafe($1, [$2], { prepare: true })")
    .replaceAll("const row = rows[0];", "const row = rows[0]!;")
    // JSON inputs must be serializable; results stay untrusted until a Zod schema parses them.
    .replace(/export interface \w+Args \{[^}]*\}/g, (declaration) =>
      declaration.replace(/: any\b/g, ": JsonValue"),
    )
    .replace(/: any\b/g, ": unknown")
    .replace(/\n+$/, "\n");
  // Queries take the client's QuerySql, so the same function runs on the pool or inside a
  // transaction (values and the attempt outcome commit together).
  const imports = body.includes(": JsonValue") ? "JsonValue, QuerySql as Sql" : "QuerySql as Sql";
  const strictSource = body.replace(
    'import { Sql } from "postgres";',
    `import type { ${imports} } from "../../client";`,
  );
  if (strictSource !== source) writeFileSync(filePath, strictSource);
}
