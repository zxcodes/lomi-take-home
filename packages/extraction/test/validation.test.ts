import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { describe, expect, it } from "vitest";

import { isQuoteInText, locateQuote } from "../src/evidence.ts";
import type { ModelFieldOutput } from "../src/model-output.ts";
import { GAP_REASON, validateModelOutput } from "../src/validation.ts";
import { parseFixturePdf } from "./fixtures.ts";

const invoice = await parseFixturePdf("documents/invoice-001.pdf");
const lease = await parseFixturePdf("documents/lease-excerpt-001.pdf");
const report = await parseFixturePdf("documents/market-report-excerpt-001.pdf");

function answer(field: string, value: string, quote: string): ModelFieldOutput {
  return { field, value, quote, reason: null };
}

const invoiceAnswers = [
  answer("invoice_number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
  answer("issue_date", "2025-09-14", "Issue Date: 2025-09-14"),
  answer("due_date", "2025-10-14", "Due Date: 2025-10-14"),
  answer("vendor_name", "Meridian Office Supplies LLC", "MERIDIAN OFFICE SUPPLIES LLC"),
  answer("total_amount", "$5,230.29", "Total Due: $5,230.29"),
];

function validateInvoice(fields: ModelFieldOutput[]) {
  return validateModelOutput(EXPECTED_FIELDS.invoice, { fields }, invoice);
}

describe("evidence validation", () => {
  it("accepts quotes that differ from the parsed text only in whitespace and line breaks", () => {
    // unpdf ends every visual line with "\n", so a passage that wraps in the PDF is not a
    // substring of the raw text when the model quotes it on one line.
    expect(lease).toContain("twenty-four (24)\nmonths");
    expect(lease).not.toContain("twenty-four (24) months");

    const results = validateModelOutput(
      EXPECTED_FIELDS.lease,
      {
        fields: [
          answer("tenant_name", "Dana Okafor", 'Dana Okafor ("Tenant")'),
          answer("monthly_rent", "$2,350.00", "monthly  rent of\t$2,350.00"),
          answer("security_deposit", "$3,525.00", "the sum of $3,525.00"),
          answer("lease_start", "2025-03-01", "commencing on March 1, 2025"),
          answer("term_months", "24", "twenty-four (24) months"),
        ],
      },
      lease,
    );

    expect(results.map((result) => result.value)).toEqual([
      "Dana Okafor",
      "$2,350.00",
      "$3,525.00",
      "2025-03-01",
      "24",
    ]);
  });

  it("turns a quote with one changed character into a gap that keeps the rejected quote", () => {
    const [, , , , total] = validateInvoice([
      ...invoiceAnswers.slice(0, 4),
      answer("total_amount", "$5,230.28", "Total Due: $5,230.28"),
    ]);

    expect(total).toEqual({
      field: "total_amount",
      valueType: "money",
      value: null,
      reason: GAP_REASON.quoteNotInText,
      rejectedQuote: "Total Due: $5,230.28",
    });
  });

  it("does not fold case: a re-cased quote is not verbatim", () => {
    const [, , , vendor] = validateInvoice([
      ...invoiceAnswers.slice(0, 3),
      answer("vendor_name", "Meridian Office Supplies LLC", "Meridian Office Supplies LLC"),
      ...invoiceAnswers.slice(4),
    ]);

    expect(vendor).toMatchObject({ value: null, rejectedQuote: "Meridian Office Supplies LLC" });
  });

  it("rejects a value the document does not contain, whatever quote the model invents", () => {
    // The market report states no household income; a model that fills it anyway is caught.
    const results = validateModelOutput(
      EXPECTED_FIELDS.market_report,
      {
        fields: [
          answer("median_household_income", "$78,400", "median household income of $78,400"),
        ],
      },
      report,
    );

    expect(results.at(-1)).toMatchObject({
      field: "median_household_income",
      value: null,
      reason: GAP_REASON.quoteNotInText,
    });
  });

  it("turns omitted fields, null values and unquoted values into gaps with reasons", () => {
    const results = validateInvoice([
      answer("invoice_number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
      { field: "issue_date", value: null, quote: null, reason: "No issue date is printed." },
      { field: "due_date", value: null, quote: null, reason: null },
      { field: "vendor_name", value: "Meridian Office Supplies LLC", quote: null, reason: null },
    ]);

    expect(results.map((result) => (result.value === null ? result.reason : "value"))).toEqual([
      "value",
      "No issue date is printed.",
      GAP_REASON.notFound,
      GAP_REASON.noQuote,
      GAP_REASON.omitted,
    ]);
  });

  it("treats a blank quote as no quote", () => {
    const [invoiceNumber] = validateInvoice([answer("invoice_number", "INV-2025-0847", " \n\t")]);

    expect(invoiceNumber).toMatchObject({ value: null, reason: GAP_REASON.noQuote });
    expect(isQuoteInText(invoice, " \n\t")).toBe(false);
    expect(locateQuote(invoice, "")).toBeNull();
  });

  it("returns one result per expected field in expected order and ignores invented fields", () => {
    const results = validateInvoice([
      answer("purchase_order", "PO-1", "Invoice Number"),
      ...invoiceAnswers.toReversed(),
      answer("Invoice_Number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
    ]);

    expect(results.map((result) => [result.field, result.value])).toEqual([
      ["invoice_number", "INV-2025-0847"],
      ["issue_date", "2025-09-14"],
      ["due_date", "2025-10-14"],
      ["vendor_name", "Meridian Office Supplies LLC"],
      ["total_amount", "$5,230.29"],
    ]);
  });

  it("does not pick between two answers for one field", () => {
    const [invoiceNumber] = validateInvoice([
      answer("invoice_number", "INV-2025-0847", "Invoice Number: INV-2025-0847"),
      answer("invoice_number", "2025-0847", "INV-2025-0847"),
      ...invoiceAnswers.slice(1),
    ]);

    expect(invoiceNumber).toMatchObject({ value: null, reason: GAP_REASON.duplicate });
  });

  it("matches compatibility forms a PDF text layer carries, such as ligatures and NBSP", () => {
    const text = "Final ﬁgure: €1 200";
    const quote = "Final figure: €1 200";

    expect(isQuoteInText(text, quote)).toBe(true);
    expect(locateQuote(text, "figure")).toEqual({ start: 6, end: 11 });
  });
});
