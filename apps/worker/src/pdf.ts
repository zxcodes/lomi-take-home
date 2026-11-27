import { extractText } from "unpdf";

/** The PDF's text layer, pages merged: the text evidence is checked against. */
export async function parsePdf(bytes: Uint8Array): Promise<string> {
  // pdf.js may transfer the buffer it is given; a copy keeps the caller's bytes intact.
  const { text } = await extractText(new Uint8Array(bytes), { mergePages: true });
  return text;
}
