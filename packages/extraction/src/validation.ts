import type { FieldValueType } from "@doc-review/protocol/documents";
import type { ExpectedField } from "@doc-review/protocol/expected-fields";

import { isQuoteInText } from "./evidence.ts";
import type { ModelFieldOutput, ModelOutput } from "./model-output.ts";

/** A value whose quote was found verbatim in the version's own text. */
export type ExtractedValue = {
  readonly field: string;
  readonly valueType: FieldValueType;
  readonly value: string;
  readonly quote: string;
};

/** A field with no trusted value, and the reason a reviewer reads. */
export type ExtractionGap = {
  readonly field: string;
  readonly valueType: FieldValueType;
  readonly value: null;
  readonly reason: string;
  /** What the model quoted when the quote was not found in the text; otherwise null. */
  readonly rejectedQuote: string | null;
};

export type FieldResult = ExtractedValue | ExtractionGap;

export const GAP_REASON = {
  omitted: "The model did not return this field.",
  notFound: "The model found no value for this field.",
  noQuote: "The model gave a value without quoting the document.",
  quoteNotInText: "The quoted evidence does not appear in this version's text.",
  duplicate: "The model returned this field more than once.",
} as const;

function gap(expected: ExpectedField, reason: string, rejectedQuote: string | null): ExtractionGap {
  return {
    field: expected.field,
    valueType: expected.type,
    value: null,
    reason,
    rejectedQuote,
  };
}

function validateEntry(
  expected: ExpectedField,
  entry: ModelFieldOutput,
  text: string,
): FieldResult {
  // Blank strings carry nothing, so they count as absent rather than as a value or a quote.
  if (entry.value === null || entry.value.trim() === "") {
    const reason = entry.reason?.trim();
    return gap(
      expected,
      reason === undefined || reason === "" ? GAP_REASON.notFound : reason,
      null,
    );
  }
  if (entry.quote === null || entry.quote.trim() === "") {
    return gap(expected, GAP_REASON.noQuote, null);
  }
  if (!isQuoteInText(text, entry.quote)) {
    return gap(expected, GAP_REASON.quoteNotInText, entry.quote);
  }
  return {
    field: expected.field,
    valueType: expected.type,
    value: entry.value,
    quote: entry.quote,
  };
}

/**
 * One result per expected field, in expected order, checked against `text`: the parsed text of
 * the version being extracted. Entries for fields that were not asked for are ignored.
 */
export function validateModelOutput(
  expectedFields: readonly ExpectedField[],
  output: ModelOutput,
  text: string,
): FieldResult[] {
  return expectedFields.map((expected) => {
    const entries = output.fields.filter((entry) => entry.field === expected.field);
    const [entry] = entries;
    if (entry === undefined) return gap(expected, GAP_REASON.omitted, null);
    // Two answers for one field mean the model contradicted itself or repeated itself; keeping
    // either would make the stored value depend on output order. The reviewer fills the gap.
    if (entries.length > 1) return gap(expected, GAP_REASON.duplicate, null);
    return validateEntry(expected, entry, text);
  });
}
