import { describe, expect, it } from "vitest";

import { isQuoteInText, locateQuote } from "../src/evidence.ts";
import { normaliseText } from "../src/normalise.ts";
import { parseAllFixtures } from "./fixtures.ts";

const fixtures = await parseAllFixtures();

// Quotes a model could plausibly return for a text: every run of 1, 3 and 8 of its words joined
// by single spaces (so crossing unpdf's line breaks), the same run reflowed with other
// whitespace, and the run with one character changed, which may or may not occur elsewhere.
function wordRuns(text: string) {
  const words = normaliseText(text).split(" ");
  return [1, 3, 8].flatMap((length) =>
    words.slice(0, words.length - length + 1).map((_, start) => {
      const run = words.slice(start, start + length);
      const quote = run.join(" ");
      const middle = Math.floor(quote.length / 2);
      const swapped = quote[middle] === "x" ? "y" : "x";
      return {
        quote,
        reflowed: run.join("\n \t"),
        changed: `${quote.slice(0, middle)}${swapped}${quote.slice(middle + 1)}`,
      };
    }),
  );
}

// Present exactly when locatable, and the located span is the quote.
function agrees(text: string, quote: string): boolean {
  const location = locateQuote(text, quote);
  if (location === null) return !isQuoteInText(text, quote);
  const highlighted = normaliseText(text.slice(location.start, location.end));
  return isQuoteInText(text, quote) && highlighted === normaliseText(quote);
}

describe.each(fixtures)("$file", ({ text }) => {
  const runs = wordRuns(text);

  it("finds every run of the text's own words, across line breaks and reflowed", () => {
    const quotes = runs.flatMap((run) => [run.quote, run.reflowed]);

    expect(quotes.filter((quote) => !isQuoteInText(text, quote))).toEqual([]);
  });

  it("locates a quote exactly when the evidence check finds it, at a span that matches it", () => {
    const quotes = runs.flatMap((run) => [run.quote, run.reflowed, run.changed]);

    expect(quotes.filter((quote) => !agrees(text, quote))).toEqual([]);
  });
});

describe("quote location", () => {
  const lease = fixtures.find((fixture) => fixture.id === "doc-lease-001");
  const invoiceV2 = fixtures.find((fixture) => fixture.file === "documents/invoice-001.v2.pdf");

  it("returns offsets in the original text, spanning the line break unpdf put inside the quote", () => {
    const text = lease?.text ?? "";
    const location = locateQuote(text, "Harborview Residential LP");

    expect(location && text.slice(location.start, location.end)).toBe("Harborview\nResidential LP");
  });

  it("returns the first of several matches", () => {
    // The revised invoice repeats the issue date in its closing note.
    const text = invoiceV2?.text ?? "";

    expect(text.indexOf("2025-09-14")).not.toBe(text.lastIndexOf("2025-09-14"));
    expect(locateQuote(text, "2025-09-14")?.start).toBe(text.indexOf("2025-09-14"));
  });
});
