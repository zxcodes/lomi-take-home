import { EXPECTED_FIELDS } from "@doc-review/protocol/expected-fields";
import { expect, it } from "vitest";

import { readFixture } from "./fixtures.ts";

it("keeps the shared expected fields equal to fixtures/expected-fields.json", async () => {
  const fixture: unknown = JSON.parse(await readFixture("expected-fields.json"));
  expect(EXPECTED_FIELDS).toEqual(fixture);
});
