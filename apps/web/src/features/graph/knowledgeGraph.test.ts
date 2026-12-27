import assert from "node:assert/strict";
import test from "node:test";
import { layoutOrbitBooks, orbitCenter } from "./graphData.js";

test("layoutOrbitBooks places every book around the reader without stacking them on the center", () => {
  const books = Array.from({ length: 33 }, (_, index) => ({ id: `book-${index}` }));
  const layout = layoutOrbitBooks(books, 1200, 760);

  assert.equal(layout.length, 33);
  assert.deepEqual(
    layout.map((item) => item.id),
    books.map((book) => book.id)
  );

  const center = orbitCenter(1200, 760);
  for (const item of layout) {
    const distance = Math.hypot(item.x - center.x, item.y - center.y);
    assert.ok(distance > 70, `${item.id} stayed too close to the reader`);
    assert.ok(item.x > 20 && item.x < 1180);
    assert.ok(item.y > 20 && item.y < 740);
    assert.ok(item.scale >= 0.9, `${item.id} was scaled too small to read`);
  }

  for (let i = 0; i < layout.length; i += 1) {
    for (let j = i + 1; j < layout.length; j += 1) {
      const gap = Math.hypot(layout[i].x - layout[j].x, layout[i].y - layout[j].y);
      assert.ok(gap > 70, `${layout[i].id} overlaps ${layout[j].id}`);
    }
  }
});

test("layoutOrbitBooks keeps a narrow graph readable", () => {
  const books = Array.from({ length: 33 }, (_, index) => ({ id: `book-${index}` }));
  const layout = layoutOrbitBooks(books, 390, 1080);
  assert.equal(layout.length, 33);
  for (let i = 0; i < layout.length; i += 1) {
    for (let j = i + 1; j < layout.length; j += 1) {
      const gap = Math.hypot(layout[i].x - layout[j].x, layout[i].y - layout[j].y);
      assert.ok(gap > 52, `${layout[i].id} overlaps ${layout[j].id} on a narrow screen`);
    }
  }
});

test("layoutOrbitBooks returns no points before the stage has a size", () => {
  assert.deepEqual(layoutOrbitBooks([{ id: "a" }], 0, 0), []);
});
