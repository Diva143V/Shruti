import assert from "node:assert/strict";
import test from "node:test";
import { sacredBooks } from "./data/sacred.js";
import { getSacredOverview } from "./sacredSyllabus.js";

test("all 9 sacred texts provide complete introduction and navigable syllabus", () => {
  assert.equal(sacredBooks.length, 9);
  for (const book of sacredBooks) {
    const overview = getSacredOverview(book);
    assert.ok(overview, `missing sacred overview for ${book.id}`);
    assert.equal(overview.bookId, book.id);
    assert.ok(overview.introduction.tradition.length > 0);
    assert.ok(overview.introduction.thesis.length > 0);
    assert.ok(overview.introduction.keyConcepts.length > 0);
    assert.ok(overview.introduction.claims.length > 0);
    assert.ok(overview.syllabus.length >= 4, `expected >=4 syllabus entries for ${book.id}`);
    for (const entry of overview.syllabus) {
      assert.ok(entry.chapterPath.length > 0, `${book.id} entry missing chapterPath`);
      assert.match(entry.locusPrefix, /^[a-z]{2,4}:$/);
    }
  }
});
