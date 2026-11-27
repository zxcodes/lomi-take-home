import { normaliseText, normaliseWithSources } from "./normalise.ts";

/** Half-open offsets into the original, un-normalised text. */
export type QuoteLocation = { readonly start: number; readonly end: number };

/** Whether `quote` appears verbatim in `text`, up to whitespace and Unicode normalisation. */
export function isQuoteInText(text: string, quote: string): boolean {
  const needle = normaliseText(quote);
  return needle !== "" && normaliseText(text).includes(needle);
}

/**
 * Where the first match of `quote` sits in the original `text`, for highlighting. Searches the
 * same normalised form as isQuoteInText, so a quote is locatable exactly when it is present.
 */
export function locateQuote(text: string, quote: string): QuoteLocation | null {
  const needle = normaliseText(quote);
  if (needle === "") return null;
  const haystack = normaliseWithSources(text);
  const index = haystack.text.indexOf(needle);
  if (index === -1) return null;
  const first = haystack.sources[index];
  const last = haystack.sources[index + needle.length - 1];
  // Unreachable: every code unit of the normalised text has a source.
  if (first === undefined || last === undefined) return null;
  return { start: first.start, end: last.end };
}
