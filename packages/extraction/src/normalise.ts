// One code point that is not a combining mark, with the marks that follow it, or a run of marks
// with no base. Normalising cluster by cluster keeps every output character traceable to the
// original span it came from, which is what lets a match be highlighted in the original text.
// It equals normalising the whole string except where composition joins two non-mark code
// points (Hangul conjoining jamo), which parsed PDF text does not produce.
const CLUSTER = /[^\p{M}]\p{M}*|\p{M}+/gu;
const WHITESPACE = /\s/u;

/** Half-open range of a normalised character's source in the original text. */
type SourceSpan = { readonly start: number; readonly end: number };

export type NormalisedText = {
  readonly text: string;
  /** One entry per UTF-16 code unit of `text`: the original span it came from. */
  readonly sources: readonly SourceSpan[];
};

/**
 * The comparison form of a text: NFKC, every whitespace run collapsed to one space, trimmed.
 *
 * NFKC rather than NFC: PDF text layers carry compatibility forms (ligatures such as "ﬁ",
 * non-breaking and typographic spaces, full-width digits) that a model copying the passage
 * writes back as their plain equivalents. NFKC folds exactly those presentation variants; NFC
 * would reject such a quote although it is the same passage. Case, punctuation and spelling are
 * left alone, so a match still means the passage is in the document.
 */
export function normaliseWithSources(original: string): NormalisedText {
  let text = "";
  const sources: SourceSpan[] = [];
  let pendingSpace: { start: number; end: number } | null = null;

  for (const match of original.matchAll(CLUSTER)) {
    const start = match.index;
    const end = start + match[0].length;
    for (const char of match[0].normalize("NFKC")) {
      if (WHITESPACE.test(char)) {
        if (pendingSpace === null) pendingSpace = { start, end };
        else pendingSpace.end = end;
        continue;
      }
      // Leading whitespace is dropped and trailing whitespace is never flushed: the trim.
      if (pendingSpace !== null && text.length > 0) {
        text += " ";
        sources.push(pendingSpace);
      }
      pendingSpace = null;
      text += char;
      // A character outside the BMP is two code units; both point at the same span.
      for (let unit = 0; unit < char.length; unit += 1) sources.push({ start, end });
    }
  }

  return { text, sources };
}

export function normaliseText(original: string): string {
  return normaliseWithSources(original).text;
}
