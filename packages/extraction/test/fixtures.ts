import { readFile } from "node:fs/promises";

import { DocumentType } from "@doc-review/protocol/documents";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";

const FIXTURES = new URL("../../../fixtures/", import.meta.url);

const Manifest = z.array(
  z.object({
    id: z.string(),
    type: DocumentType,
    versions: z.array(z.object({ version: z.number(), file: z.string() })),
  }),
);

export function readFixture(path: string): Promise<string> {
  return readFile(new URL(path, FIXTURES), "utf8");
}

/** The text the worker will see: the PDF parsed with unpdf, pages merged. */
export async function parseFixturePdf(path: string): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(await readFile(new URL(path, FIXTURES))));
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

/** Every version of every fixture document, parsed. */
export async function parseAllFixtures() {
  const manifest = Manifest.parse(JSON.parse(await readFixture("documents.json")));
  const versions = manifest.flatMap((document) =>
    document.versions.map((version) => ({ id: document.id, type: document.type, ...version })),
  );
  return Promise.all(
    versions.map(async (version) => ({ ...version, text: await parseFixturePdf(version.file) })),
  );
}
