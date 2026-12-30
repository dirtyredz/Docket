// Caller-input checks that live with the schema constants.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CODES } from "../../../src/core/errors.mjs";
import { cleanTitle } from "../../../src/core/format/schema.mjs";

test("cleanTitle trims, and names the title field when it refuses", () => {
  assert.equal(cleanTitle("  New  "), "New");
  for (const bad of ["", "  ", "a\nb", undefined]) {
    assert.throws(
      () => cleanTitle(bad),
      (e) => e.code === CODES.INVALID && e.details.field === "title",
      JSON.stringify(bad),
    );
  }
});
