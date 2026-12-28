import assert from "node:assert/strict";
import test from "node:test";
import { assignOrbits, createOrbitTracks, layoutOrbitBooks, orbitCenter, sampleOrbit, sampleReaderPage, sampleReaderSpark, READER_PAGE_CYCLE } from "./graphData.js";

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

test("an orbit loops through its ellipse at an even pace", () => {
  const [track] = createOrbitTracks(1280, 720);
  assert.deepEqual(sampleOrbit(track, 0), sampleOrbit(track, 1));
  assert.ok(sampleOrbit(track, 0.25).y > 0);
  assert.ok(sampleOrbit(track, 0.75).y < 0);

  for (let i = 0; i < 128; i++) {
    const from = sampleOrbit(track, i / 128);
    const to = sampleOrbit(track, (i + 1) / 128);
    assert.ok(Math.abs((from.x / track.rx) ** 2 + (from.y / track.ry) ** 2 - 1) < 1e-9);
    const chord = Math.hypot(to.x - from.x, to.y - from.y);
    assert.ok(chord > 0);
    if (i === 0) continue;
    const previous = sampleOrbit(track, (i - 1) / 128);
    const previousChord = Math.hypot(from.x - previous.x, from.y - previous.y);
    assert.ok(Math.abs(chord / previousChord - 1) < 0.08);
  }
});

test("all books get unique slots, and the tracks stay within the stage", () => {
  for (const [width, height] of [[360, 1080], [1200, 720]]) {
    const tracks = createOrbitTracks(width, height);
    const slots = assignOrbits(34, tracks);
    const center = orbitCenter(width, height);
    assert.equal(slots.length, 34);
    assert.equal(new Set(slots.map(({ track, phase }) => track.period + "/" + phase)).size, 34);
    for (const track of tracks) {
      assert.ok(center.x - track.rx > 0 && center.x + track.rx < width);
      assert.ok(center.y - track.ry > 0 && center.y + track.ry < height);
    }
  }
});

test("the profile leaf completes a turn and restarts while hidden", () => {
  assert.equal(sampleReaderPage(0).visibility, 0);
  assert.equal(sampleReaderPage(0).angle, 0);
  assert.ok(sampleReaderPage(0.8).angle < -80);
  assert.ok(sampleReaderPage(0.8).angle > -100);
  assert.equal(sampleReaderPage(1.5).angle, -180);
  assert.deepEqual(sampleReaderPage(READER_PAGE_CYCLE), sampleReaderPage(0));
});

test("profile sparks fly from the spine to the destination on a curved path", () => {
  const start = { x: 100, y: 100 };
  const target = { x: 240, y: 100 };
  assert.deepEqual(sampleReaderSpark(start, target, 0, 0.16), { ...start, opacity: 0, scale: 0.54 });
  const mid = sampleReaderSpark(start, target, 0.5, 0.16);
  assert.equal(mid.x, 170);
  assert.ok(mid.y > 100);
  assert.equal(mid.opacity, 1);
  const end = sampleReaderSpark(start, target, 1, 0.16);
  assert.equal(end.x, target.x);
  assert.ok(Math.abs(end.y - target.y) < 1e-8);
  assert.equal(end.opacity, 0);
});
