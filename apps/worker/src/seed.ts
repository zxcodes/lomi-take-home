import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import { createPostgresClient } from "@doc-review/database/client";
import { createDocument } from "@doc-review/database/uploads";
import { DocumentType } from "@doc-review/protocol/documents";
import { z } from "zod";

import { readSeedConfig } from "./config.ts";
import { describeError, log } from "./log.ts";

// Seeds version 1 of each fixture document as queued; the worker's sweeper picks them up. Safe to
// run on every start: createDocument writes nothing for an id that exists. The source and the
// bundle sit at the same depth below the repo root (the image keeps that layout).
const FIXTURES = new URL("../../../fixtures/", import.meta.url);

const Manifest = z.array(
  z.object({
    id: z.string().min(1),
    type: DocumentType,
    title: z.string().min(1),
    versions: z.array(z.object({ version: z.number().int().positive(), file: z.string() })),
  }),
);

let config: ReturnType<typeof readSeedConfig>;
try {
  config = readSeedConfig();
} catch (error) {
  log("seed_failed", { error: describeError(error) });
  process.exit(1);
}

const sql = createPostgresClient(config.DATABASE_URL);
try {
  const manifest = Manifest.parse(
    JSON.parse(await readFile(new URL("documents.json", FIXTURES), "utf8")),
  );
  for (const document of manifest) {
    const first = document.versions.find((version) => version.version === 1);
    if (first === undefined) throw new Error(`${document.id} has no version 1 in the manifest`);
    const created = await createDocument(sql, {
      id: document.id,
      type: document.type,
      title: document.title,
      fileName: basename(first.file),
      pdf: new Uint8Array(await readFile(new URL(first.file, FIXTURES))),
    });
    log(created === null ? "seed_exists" : "seed_created", {
      documentId: document.id,
      versionId: created?.versionId,
    });
  }
  await sql.end({ timeout: 5 });
} catch (error) {
  log("seed_failed", { error: describeError(error) });
  await sql.end({ timeout: 5 });
  process.exit(1);
}
