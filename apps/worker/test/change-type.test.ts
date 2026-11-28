import { getVersionDetail } from "@doc-review/database/queries/documents";
import { changeDocumentType } from "@doc-review/database/uploads";
import type { ModelFieldOutput } from "@doc-review/extraction/model-output";
import type { ExtractionPrompt } from "@doc-review/extraction/prompt";
import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import type { CallModel } from "../src/model.ts";
import {
  attemptRows,
  createTestDatabase,
  fakeModel,
  heldModel,
  invoiceAnswers,
  seedInvoice,
  TEST_TIMING,
  type TestDatabase,
  testDeps,
  type Sql,
  valueRows,
  versionRow,
} from "./harness.ts";

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
});
afterAll(async () => {
  await db?.drop();
});

const NO_RENEWAL = { ...TEST_TIMING, renewMs: 60_000 };

// The invoice read as a lease: the vendor's name is the one passage that answers a lease field,
// the rest the model cannot find.
function leaseAnswers(prompt: ExtractionPrompt): readonly ModelFieldOutput[] {
  if (!prompt.user.startsWith("Document type: lease")) return invoiceAnswers(prompt);
  return EXPECTED_FIELDS.lease.map((expected) =>
    expected.field === "tenant_name"
      ? {
          field: "tenant_name",
          value: "Meridian Office Supplies LLC",
          quote: "MERIDIAN OFFICE SUPPLIES LLC",
          reason: null,
        }
      : { field: expected.field, value: null, quote: null, reason: "Not a lease." },
  );
}

/** A fake model that also records every prompt it was sent. */
function recordingModel() {
  const prompts: ExtractionPrompt[] = [];
  const callModel: CallModel = async (prompt, signal) => {
    prompts.push(prompt);
    return fakeModel(leaseAnswers)(prompt, signal);
  };
  return { callModel, prompts };
}

async function documentRow(sql: Sql, documentId: string) {
  const [row] = await sql<{ type: string; versions: number }[]>`
    select d.type, (select count(*)::int from document_versions v where v.document_id = d.id)
      as versions
    from documents d where d.id = ${documentId}`;
  return row;
}

async function versionFile(sql: Sql, versionId: string) {
  const [row] = await sql<{ file_name: string; pdf: Buffer }[]>`
    select file_name, pdf from document_versions where id = ${versionId}`;
  return row;
}

async function reviewsOf(sql: Sql, versionId: string) {
  return [
    ...(await sql<{ field: string; decision: string; corrected_value: string | null }[]>`
      select ev.field, r.decision, r.corrected_value
      from reviews r join extracted_values ev on ev.id = r.value_id
      where ev.version_id = ${versionId}
      order by r.id`),
  ];
}

describe("changing a document's type", () => {
  it("re-extracts the same PDF under the new type as v2 and leaves v1 untouched", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    const model = recordingModel();
    const deps = testDeps(db.sql, model.callModel);
    expect(await extractVersion(deps, v1)).toBe("extracted");
    const v1Values = await valueRows(db.sql, v1);
    for (const value of v1Values) {
      if (value.field === "vendor_name") {
        await db.sql`insert into reviews (value_id, decision, corrected_value)
                     values (${value.id}, 'corrected', 'Meridian Office Supplies, LLC')`;
      } else {
        await db.sql`insert into reviews (value_id, decision) values (${value.id}, 'approved')`;
      }
    }
    const v1Reviews = await reviewsOf(db.sql, v1);

    const changed = await changeDocumentType(db.sql, { documentId, type: "lease" });
    if (changed.outcome !== "queued") throw new Error(`Expected queued, got ${changed.outcome}`);
    const v2 = changed.queued;
    expect(v2.version).toBe(2);
    expect(await documentRow(db.sql, documentId)).toEqual({ type: "lease", versions: 2 });
    expect((await versionRow(db.sql, v2.versionId)).status).toBe("queued");
    // The same PDF, copied onto the new version.
    expect(await versionFile(db.sql, v2.versionId)).toEqual(await versionFile(db.sql, v1));

    expect(await extractVersion(deps, v2.versionId)).toBe("extracted");
    // The model was asked for the lease's fields, not the invoice's.
    const v2Prompt = model.prompts.at(-1)?.user ?? "";
    expect(v2Prompt.startsWith("Document type: lease")).toBe(true);
    for (const { field } of EXPECTED_FIELDS.lease) expect(v2Prompt).toContain(`- ${field}:`);
    for (const { field } of EXPECTED_FIELDS.invoice) expect(v2Prompt).not.toContain(`- ${field}:`);

    // v2 holds exactly the lease fields, with the one verified value and gaps for the rest.
    const v2Values = await valueRows(db.sql, v2.versionId);
    expect(v2Values.map((row) => [row.field, row.value])).toEqual([
      ["lease_start", null],
      ["monthly_rent", null],
      ["security_deposit", null],
      ["tenant_name", "Meridian Office Supplies LLC"],
      ["term_months", null],
    ]);
    // No field is shared with the invoice, so nothing links back and no review carries.
    expect(v2Values.every((row) => row.previous_value_id === null)).toBe(true);
    expect(await reviewsOf(db.sql, v2.versionId)).toEqual([]);

    // Each version reads with the type it was extracted under.
    expect((await getVersionDetail(db.sql, { id: v2.versionId }))?.documentType).toBe("lease");
    const v1Detail = await getVersionDetail(db.sql, { id: v1 });
    expect([v1Detail?.documentType, v1Detail?.status]).toEqual(["invoice", "extracted"]);
    expect(await valueRows(db.sql, v1)).toEqual(v1Values);
    expect(await reviewsOf(db.sql, v1)).toEqual(v1Reviews);
  });

  it("carries reviews from the last version of the same type when the type is changed back", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    const deps = testDeps(db.sql, fakeModel(leaseAnswers));
    expect(await extractVersion(deps, v1)).toBe("extracted");
    for (const value of await valueRows(db.sql, v1)) {
      await db.sql`insert into reviews (value_id, decision) values (${value.id}, 'approved')`;
    }

    const toLease = await changeDocumentType(db.sql, { documentId, type: "lease" });
    if (toLease.outcome !== "queued") throw new Error(`Expected queued, got ${toLease.outcome}`);
    expect(await extractVersion(deps, toLease.queued.versionId)).toBe("extracted");

    const back = await changeDocumentType(db.sql, { documentId, type: "invoice" });
    if (back.outcome !== "queued") throw new Error(`Expected queued, got ${back.outcome}`);
    const v3 = back.queued.versionId;
    expect(await extractVersion(deps, v3)).toBe("extracted");

    // v3 carries from v1, the last invoice extraction, not from the lease in between.
    expect((await versionRow(db.sql, v3)).carried_from_version_id).toBe(v1);
    const carried = await reviewsOf(db.sql, v3);
    expect(carried.map((review) => review.field).sort()).toEqual(
      EXPECTED_FIELDS.invoice.map((expected) => expected.field).sort(),
    );
    expect(carried.every((review) => review.decision === "approved")).toBe(true);
  });

  it("supersedes a version mid-extraction; its late commit writes nothing", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    const held = heldModel(leaseAnswers);
    const running = extractVersion(testDeps(db.sql, held.callModel, NO_RENEWAL), v1);
    await held.called;

    const changed = await changeDocumentType(db.sql, { documentId, type: "lease" });
    if (changed.outcome !== "queued") throw new Error(`Expected queued, got ${changed.outcome}`);
    held.release();

    expect(await running).toBe("lost");
    expect((await versionRow(db.sql, v1)).status).toBe("superseded");
    expect(await valueRows(db.sql, v1)).toEqual([]);
    expect((await attemptRows(db.sql, v1)).map((row) => row.state)).toEqual(["cancelled"]);
    expect((await getVersionDetail(db.sql, { id: v1 }))?.documentType).toBe("invoice");

    const v2 = changed.queued.versionId;
    expect(await extractVersion(testDeps(db.sql, fakeModel(leaseAnswers)), v2)).toBe("extracted");
    expect((await valueRows(db.sql, v2)).map((row) => row.field)).toEqual(
      EXPECTED_FIELDS.lease.map((expected) => expected.field).sort(),
    );
    // v1 never extracted, so there is nothing to carry from.
    expect((await versionRow(db.sql, v2)).carried_from_version_id).toBeNull();
  });

  it("refuses the type the document already has and writes nothing", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    expect(await changeDocumentType(db.sql, { documentId, type: "invoice" })).toEqual({
      outcome: "same_type",
    });
    expect(await documentRow(db.sql, documentId)).toEqual({ type: "invoice", versions: 1 });
    // The queued v1 was not superseded by the refused change.
    expect((await versionRow(db.sql, v1)).status).toBe("queued");

    expect(await changeDocumentType(db.sql, { documentId: "doc-missing", type: "lease" })).toEqual({
      outcome: "not_found",
    });
  });
});
