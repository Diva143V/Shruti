import assert from "node:assert/strict";
import test from "node:test";
import { sacredBooks } from "./data/sacred.js";
import { getSacredOverview } from "./sacredSyllabus.js";

const sectionCounts: Record<string, number> = {
  ashta: 20,
  devi: 13,
  gita: 18,
  mbh: 1995,
  ram: 648,
  trika: 10,
  upan: 261,
  veda: 1799,
  yoga: 4,
};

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
    assert.equal(overview.syllabus.length, sectionCounts[overview.corpus]);
    assert.equal(new Set(overview.syllabus.map(({ id }) => id)).size, overview.syllabus.length);
    for (const entry of overview.syllabus) {
      assert.ok(entry.chapterPath.length > 0, `${book.id} entry missing chapterPath`);
      assert.match(entry.locusPrefix, /^[a-z]{2,4}:$/);
    }
  }
});

test("the syllabus reaches chapters missing from the original selection", () => {
  const samples = ["mbh:4.1", "vr:7.1", "rv:1.2", "av:12.1", "yv:40", "up:kena.2", "ks:sk.4"];
  const entries = sacredBooks.flatMap((book) => getSacredOverview(book)?.syllabus ?? []);
  for (const id of samples)
    assert.ok(
      entries.some((entry) => entry.id === id),
      id
    );
});
