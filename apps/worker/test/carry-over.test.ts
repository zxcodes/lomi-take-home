import { addVersion } from "@doc-review/database/uploads";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractVersion } from "../src/extract.ts";
import {
  createTestDatabase,
  fakeModel,
  readFixturePdf,
  seedInvoice,
  type TestDatabase,
  testDeps,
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

type ReviewRow = {
  field: string;
  id: string;
  decision: string;
  corrected_value: string | null;
  note: string | null;
  carried_from_review_id: string | null;
};

async function currentReviews(versionId: string) {
  return db.sql<ReviewRow[]>`
    select distinct on (ev.field) ev.field, r.id, r.decision, r.corrected_value, r.note,
           r.carried_from_review_id
    from extracted_values ev join reviews r on r.value_id = ev.id
    where ev.version_id = ${versionId}
    order by ev.field, r.id desc`;
}

describe("carry-over on the invoice fixture, v1 to v2", () => {
  it("leaves exactly the changed fields pending and carries the rest with their reviews", async () => {
    const { documentId, versionId: v1 } = await seedInvoice(db.sql);
    const deps = testDeps(db.sql, fakeModel());
    expect(await extractVersion(deps, v1)).toBe("extracted");

    // Review every v1 value; vendor_name is corrected, so a correction must carry too. An older
    // approval is followed by the current one, so only the latest review may carry.
    const v1Values = await valueRows(db.sql, v1);
    for (const value of v1Values) {
      await db.sql`insert into reviews (value_id, decision, note)
                   values (${value.id}, 'approved', 'superseded by the next review')`;
      if (value.field === "vendor_name") {
        await db.sql`insert into reviews (value_id, decision, corrected_value, note)
                     values (${value.id}, 'corrected', 'Meridian Office Supplies, LLC',
                             'Legal name as registered')`;
      } else {
        await db.sql`insert into reviews (value_id, decision) values (${value.id}, 'approved')`;
      }
    }
    const v1Reviews = new Map((await currentReviews(v1)).map((row) => [row.field, row]));

    const v2 = await addVersion(db.sql, {
      documentId,
      fileName: "invoice-001.v2.pdf",
      pdf: await readFixturePdf("documents/invoice-001.v2.pdf"),
    });
    if (v2 === null) throw new Error("addVersion found no document");
    expect(await extractVersion(deps, v2.versionId)).toBe("extracted");

    expect((await versionRow(db.sql, v2.versionId)).carried_from_version_id).toBe(v1);
    const v2Values = await valueRows(db.sql, v2.versionId);
    const v2Reviews = await currentReviews(v2.versionId);

    // Pending: the fields without a review on v2.
    const reviewed = new Set(v2Reviews.map((row) => row.field));
    expect(v2Values.filter((row) => !reviewed.has(row.field)).map((row) => row.field)).toEqual([
      "due_date",
      "total_amount",
    ]);
    // Carried: the same decision, value and note, linked to the v1 review it came from.
    expect(
      v2Reviews.map((row) => ({
        field: row.field,
        decision: row.decision,
        correctedValue: row.corrected_value,
        note: row.note,
        carriedFrom: row.carried_from_review_id,
      })),
    ).toEqual(
      ["invoice_number", "issue_date", "vendor_name"].map((field) => ({
        field,
        decision: v1Reviews.get(field)?.decision,
        correctedValue: v1Reviews.get(field)?.corrected_value ?? null,
        note: v1Reviews.get(field)?.note ?? null,
        carriedFrom: v1Reviews.get(field)?.id,
      })),
    );
    expect(v2Reviews.find((row) => row.field === "vendor_name")?.corrected_value).toBe(
      "Meridian Office Supplies, LLC",
    );
    // Every v2 value links to the same field on v1, changed or not.
    const v1Ids = new Map(v1Values.map((row) => [row.field, row.id]));
    expect(v2Values.map((row) => [row.field, row.previous_value_id])).toEqual(
      v2Values.map((row) => [row.field, v1Ids.get(row.field)]),
    );
    // Nothing on v1 changed.
    expect(await valueRows(db.sql, v1)).toEqual(v1Values);
    expect(new Map((await currentReviews(v1)).map((row) => [row.field, row]))).toEqual(v1Reviews);
  });
});
