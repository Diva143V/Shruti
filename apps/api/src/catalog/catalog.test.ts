import assert from "node:assert/strict";
import test from "node:test";
import {
  books,
  getBookById,
  getBooksByCollection,
  getBooksByCorpus,
  getBooksByGenre,
  getCatalogStats,
} from "./index.js";

test("catalog O(1) lookup helpers match curated books across classics, modern, and sacred collections", () => {
  const stats = getCatalogStats();
  assert.equal(stats.total, books.length);
  assert.equal(stats.classic + stats.modern + stats.sacred, books.length);
  assert.equal(stats.classic, 12);
  assert.equal(stats.modern, 12);
  assert.equal(stats.sacred, 9);

  assert.equal(getBookById("on-liberty")?.author, "John Stuart Mill");
  assert.equal(getBookById("bhagavad-gita")?.mcpCorpus, "gita");
  assert.equal(getBookById("missing-book"), undefined);

  assert.equal(getBooksByCollection("sacred").length, 9);
  assert.equal(getBooksByCorpus("gita")[0]?.id, "bhagavad-gita");
  assert.ok(getBooksByGenre("philosophy").length >= 3);
});
