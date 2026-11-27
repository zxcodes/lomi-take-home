import { extractText } from "unpdf";

/** The PDF's text layer, pages merged: the text evidence is checked against. */
export async function parsePdf(bytes: Uint8Array): Promise<string> {
  // pdf.js may transfer the buffer it is given; a copy keeps the caller's bytes intact.
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
  // Some PDFs carry NUL characters in their text layer. Postgres text cannot store them, and
  // they are never part of what a reader sees, so they are dropped before anything uses the text.
  return text.replaceAll("\u0000", "");
}
