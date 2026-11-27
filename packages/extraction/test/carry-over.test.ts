import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { describe, expect, it } from "vitest";

import { decideCarryOver, type PreviousField, type Review } from "../src/carry-over.ts";
import type { ModelFieldOutput } from "../src/model-output.ts";
import { normaliseText } from "../src/normalise.ts";
import { validateModelOutput } from "../src/validation.ts";
import { parseFixturePdf } from "./fixtures.ts";

const v1Text = await parseFixturePdf("documents/invoice-001.pdf");
const v2Text = await parseFixturePdf("documents/invoice-001.v2.pdf");

function answer(field: string, value: string, quote: string): ModelFieldOutput {
  return { field, value, quote, reason: null };
}

// Faked model answers. Every quote is a passage of that version's parsed text.
const v1Answers = [
  answer("invoice_number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
  answer("issue_date", "2025-09-14", "Issue Date: 2025-09-14"),
  answer("due_date", "2025-10-14", "Due Date: 2025-10-14"),
  answer("vendor_name", "Meridian Office Supplies LLC", "MERIDIAN OFFICE SUPPLIES LLC"),
  answer("total_amount", "$5,230.29", "Total Due: $5,230.29"),
];
// v2 changes the due date (Net 30 to Net 60) and the total (two more chairs). The invoice
// number is quoted differently on purpose: a review must not depend on the model repeating
// its own quote.
const v2Answers = [
  answer("invoice_number", "INV-2025-0847", "INV-2025-0847"),
  answer("issue_date", "2025-09-14", "Issue Date: 2025-09-14"),
  answer("due_date", "2025-11-13", "Due Date: 2025-11-13"),
  answer("vendor_name", "Meridian Office Supplies LLC", "MERIDIAN OFFICE SUPPLIES LLC"),
  answer("total_amount", "$6,126.45", "Total Due: $6,126.45"),
];

const approved: Review = { decision: "approved", note: null };
const corrected: Review = {
  decision: "corrected",
  correctedValue: "Meridian Office Supplies, LLC",
  note: "Legal name as registered",
};
const approvedWithNote: Review = { decision: "approved", note: "Matches the PO" };
const allReviewed = new Map<string, Review>([
  ["invoice_number", approved],
  ["issue_date", approved],
  ["due_date", approved],
  ["vendor_name", corrected],
  ["total_amount", approvedWithNote],
]);

function extract(fields: ModelFieldOutput[], text: string) {
  return validateModelOutput(EXPECTED_FIELDS.invoice, { fields }, text);
}

function reviewed(fields: ModelFieldOutput[], reviews: ReadonlyMap<string, Review>) {
  return extract(fields, v1Text).map((result): PreviousField => ({
    result,
    review: reviews.get(result.field) ?? null,
  }));
}

function outcomes(previous: PreviousField[], fields: ModelFieldOutput[], text: string) {
  return decideCarryOver(previous, extract(fields, text), text).map((decision) =>
    decision.outcome === "carry"
      ? [decision.field, "carry", decision.review]
      : [decision.field, decision.cause],
  );
}

function withAnswer(fields: ModelFieldOutput[], replacement: ModelFieldOutput) {
  return fields.map((entry) => (entry.field === replacement.field ? replacement : entry));
}

describe("carry-over on the invoice v1 to v2 fixture", () => {
  it("uses faked answers whose quotes are really in each version's text", () => {
    expect(extract(v1Answers, v1Text).filter((result) => result.value === null)).toEqual([]);
    expect(extract(v2Answers, v2Text).filter((result) => result.value === null)).toEqual([]);
  });

  it("leaves exactly the two changed fields pending and carries the rest with their reviews", () => {
    expect(outcomes(reviewed(v1Answers, allReviewed), v2Answers, v2Text)).toEqual([
      ["invoice_number", "carry", approved],
      ["issue_date", "carry", approved],
      ["due_date", "quote_gone"],
      ["vendor_name", "carry", corrected],
      ["total_amount", "quote_gone"],
    ]);
  });

  it("shows the previous value and review beside a pending value", () => {
    const previous = reviewed(v1Answers, allReviewed);
    const decisions = decideCarryOver(previous, extract(v2Answers, v2Text), v2Text);

    expect(decisions.find((decision) => decision.field === "due_date")?.previous).toEqual({
      result: expect.objectContaining({ value: "2025-10-14", quote: "Due Date: 2025-10-14" }),
      review: approved,
    });
  });
});

describe("carry-over holds up when the text moves", () => {
  it("carries unchanged fields when a line is added and all whitespace reflows", () => {
    // A new first line, then v1's words rewrapped five to a line with double spaces between.
    const reflowed = normaliseText(v1Text)
      .split(" ")
      .map((word, index) => (index % 5 === 4 ? `${word}\n` : `${word}  `))
      .join("");
    const shifted = `Copy for records\n${reflowed}`;
    // No quote of v1 survives as a raw substring: only the normalised comparison finds them.
    expect(v1Answers.filter((entry) => shifted.includes(entry.quote ?? ""))).toEqual([]);

    expect(outcomes(reviewed(v1Answers, allReviewed), v1Answers, shifted)).toEqual([
      ["invoice_number", "carry", approved],
      ["issue_date", "carry", approved],
      ["due_date", "carry", approved],
      ["vendor_name", "carry", corrected],
      ["total_amount", "carry", approvedWithNote],
    ]);
  });

  it("leaves a field pending when its value is unchanged but its evidence is gone", () => {
    const relabelled = v1Text.replace("Due Date: 2025-10-14", "Payment Due By: 2025-10-14");
    const next = withAnswer(
      v1Answers,
      answer("due_date", "2025-10-14", "Payment Due By: 2025-10-14"),
    );

    expect(outcomes(reviewed(v1Answers, allReviewed), next, relabelled)).toContainEqual([
      "due_date",
      "quote_gone",
    ]);
  });

  it("leaves a field pending when its evidence is still there but the value read differs", () => {
    const next = withAnswer(
      v2Answers,
      answer("vendor_name", "Meridian Office Supplies", "MERIDIAN OFFICE SUPPLIES LLC"),
    );

    expect(outcomes(reviewed(v1Answers, allReviewed), next, v2Text)).toContainEqual([
      "vendor_name",
      "value_changed",
    ]);
  });
});

describe("carry-over has nothing to carry", () => {
  it("leaves a never-reviewed previous value pending", () => {
    const reviews = new Map(allReviewed);
    reviews.delete("invoice_number");

    expect(outcomes(reviewed(v1Answers, reviews), v2Answers, v2Text)).toContainEqual([
      "invoice_number",
      "unreviewed",
    ]);
  });

  it("leaves a field pending when the previous result was a gap, even if it was corrected", () => {
    const v1WithGap = withAnswer(v1Answers, {
      field: "issue_date",
      value: null,
      quote: null,
      reason: "Unreadable",
    });
    const reviews = new Map(allReviewed).set("issue_date", {
      decision: "corrected",
      correctedValue: "2025-09-14",
      note: null,
    });

    expect(outcomes(reviewed(v1WithGap, reviews), v2Answers, v2Text)).toContainEqual([
      "issue_date",
      "gap",
    ]);
  });

  it("leaves a field pending when the new result is a gap", () => {
    const v2WithGap = v2Answers.filter((entry) => entry.field !== "issue_date");

    expect(outcomes(reviewed(v1Answers, allReviewed), v2WithGap, v2Text)).toContainEqual([
      "issue_date",
      "gap",
    ]);
  });
});
