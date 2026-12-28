import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { books } from "../../../../api/src/books.js";
import { editionSources, splitNarration, type ReadingEdition } from "./editions.js";

const publicAssets = new URL("../../../public/", import.meta.url);

test("every curated cover is a decodable image asset path", () => {
  for (const book of books) {
    assert.ok(book.coverUrl, book.id);
    const asset = readFileSync(new URL(book.coverUrl.slice(1), publicAssets));
    if (book.coverUrl.endsWith(".webp")) {
      assert.equal(asset.toString("ascii", 8, 12), "WEBP", book.id);
    } else {
      assert.equal(asset.readUInt16BE(0), 0xffd8, book.id);
    }
  }
});

test("only the 12 Classics have complete navigable editions", () => {
  const classics = books.filter((book) => book.collection === "classics");
  assert.equal(classics.length, 12);
  assert.deepEqual(Object.keys(editionSources).sort(), classics.map(({ id }) => id).sort());
  for (const { id } of classics) {
    const edition = JSON.parse(readFileSync(new URL(`editions/${id}.json`, publicAssets), "utf8")) as ReadingEdition;
    assert.equal(edition.chapters.length, 20, id);
    for (const chapter of edition.chapters) {
      assert.ok(chapter.length >= 2 && chapter.length <= 5, id);
      for (const page of chapter) {
        assert.ok(page.length >= 2 && page.length <= 5, id);
        assert.ok(page.every((block) => block.trim() && !block.includes("\uFFFD")), id);
      }
    }
  }
});

test("long edition pages stay within the speech API limit without dropping text", () => {
  const text = "I saw the river! Then it rose. “So it begins,” I said.\n".repeat(200).trim();
  const chunks = splitNarration(text);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 1900));
  assert.equal(chunks.join(" ").replace(/\s+/g, " "), text.replace(/\s+/g, " "));
  assert.equal(splitNarration("🎧".repeat(2000)).join(""), "🎧".repeat(2000));
});
