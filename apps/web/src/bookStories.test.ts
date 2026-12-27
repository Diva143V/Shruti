import assert from "node:assert/strict";
import test from "node:test";
import { getBookStory } from "./bookStories.js";

const SACRED_IDS = [
  "mahabharata",
  "ramayana",
  "vedas",
  "upanishads",
  "bhagavad-gita",
  "devi-mahatmya",
  "kashmiri-shaivism",
  "ashtavakra-gita",
  "yoga-sutras",
] as const;

const NON_SACRED_IDS = [
  "pride-and-prejudice",
  "on-liberty",
  "frankenstein",
  "meditations",
  "jane-eyre",
  "walden",
  "the-time-machine",
  "little-women",
  "the-republic",
  "dracula",
  "the-great-gatsby",
  "a-room-of-ones-own",
  "the-silent-patient",
  "none-of-this-is-true",
  "the-god-of-the-woods",
  "project-hail-mary",
  "dark-matter",
  "this-is-how-you-lose-the-time-war",
  "normal-people",
  "the-loneliness-of-sonia-and-sunny",
  "dating-dr-dil",
  "yellowface",
  "midnight-at-malabar-house",
  "club-you-to-death",
] as const;

const SYNTHETIC_PARABLE_MARKERS = [
  "Flood coordinator Jaya",
  "A maker named Rini",
  "nobody volunteered to coordinate",
  "Savi agreed to organize",
  "theater technician named Anu",
  "mediator Jin",
  "Violin student Jo",
  "music teacher asked her students",
];

test("sacred texts use locus-anchored Viśvarūpa study guides with zero synthetic parables", () => {
  for (const id of SACRED_IDS) {
    const pages = getBookStory(id);
    assert.ok(pages && pages.length >= 5, `expected >= 5 pages for sacred text ${id}`);
    for (const page of pages) {
      assert.equal(page.sourceKind, "sacred-study-guide");
      assert.ok(page.citation && page.citation.length > 0, `${id} page missing citation`);
      assert.ok(
        page.visvarupaUrl?.startsWith("https://visvarupa.pages.dev/"),
        `${id} page missing canonical visvarupaUrl`
      );
      assert.ok(page.paragraphs.length > 0, `${id} page has no paragraphs`);
      const text = `${page.title} ${page.paragraphs.join(" ")}`;
      for (const marker of SYNTHETIC_PARABLE_MARKERS) {
        assert.ok(
          !text.includes(marker),
          `${id} still contains synthetic parable marker: ${marker}`
        );
      }
    }
  }
});

test("non-sacred titles remain untouched companion stories", () => {
  for (const id of NON_SACRED_IDS) {
    const pages = getBookStory(id);
    assert.ok(pages && pages.length > 0, `expected pages for ${id}`);
    for (const page of pages) {
      assert.equal(page.sourceKind, "companion-story");
    }
  }
});
