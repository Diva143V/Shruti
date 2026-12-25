import test from "node:test";
import assert from "node:assert/strict";
import type { SourcePassage } from "@book-tale/shared";
import { analyzePdfStructure } from "./pdfStructure.js";

const longStory = (label: string) =>
  `${label}\n\nRain drummed across the narrow balcony while Arjun folded the letter twice and slid it beneath the brass lamp. He had promised himself he would never open another message from Bengaluru, yet the handwriting on the envelope looked unmistakably urgent. Downstairs the gate creaked open, voices lingered beneath the gulmohar tree, and the whole street held its breath before answering.`;

test("analyzePdfStructure skips cover, copyright, dedication, and TOC to find Chapter 1", async () => {
  const pages: SourcePassage[] = [
    { page: 1, text: "THE GLASS COURTYARD\n\nA Novel\nAnanya Mehta" },
    { page: 2, text: "Copyright © 2024 Ananya Mehta. All rights reserved. ISBN 978-0-123456-78-9. First published by River Press." },
    { page: 3, text: "For Amma and Appa, who taught me how to listen." },
    { page: 4, text: "Contents\nChapter 1 ........ 5\nChapter 2 ........ 12\nChapter 3 ........ 28\nAbout the Author ... 40" },
    { page: 5, text: longStory("Chapter 1") },
    { page: 6, text: longStory("She stood at the platform waiting for the overnight train.") },
    { page: 7, text: longStory("Morning arrived slowly over the rice fields.") },
    { page: 8, text: "Acknowledgments\n\nThank you to my editor and friends for reading early drafts." },
    { page: 9, text: "About the Author\n\nAnanya Mehta lives in Kochi and writes literary fiction." },
  ];

  const structure = await analyzePdfStructure(pages, {
    title: "The Glass Courtyard",
    author: "Ananya Mehta",
    totalPages: 9,
  });

  assert.equal(structure.storyStartPage, 5);
  assert.equal(structure.storyEndPage, 7);
  assert.deepEqual(structure.frontMatterPages, [1, 2, 3, 4]);
  assert.deepEqual(structure.backMatterPages, [8, 9]);
  assert.equal(structure.confidence, "high");
  assert.equal(structure.source, "heuristic");
});

test("analyzePdfStructure starts short essays on page 1 without skipping pages", async () => {
  const pages: SourcePassage[] = [
    { page: 1, text: longStory("Shared Resources Essay") },
    { page: 2, text: longStory("During a drought, fair rationing tests every neighborhood.") },
  ];

  const structure = await analyzePdfStructure(pages, { totalPages: 2 });
  assert.equal(structure.storyStartPage, 1);
  assert.equal(structure.storyEndPage, 2);
  assert.deepEqual(structure.frontMatterPages, []);
  assert.deepEqual(structure.backMatterPages, []);
});

test("analyzePdfStructure uses AI tie-breaker when confidence is low and falls back safely on bad JSON", async () => {
  const ambiguous: SourcePassage[] = Array.from({ length: 6 }, (_, i) => ({
    page: i + 1,
    text: i < 2 ? "Some short fragment without clear markers." : "Another brief uncategorized line.",
  }));

  const withAi = await analyzePdfStructure(ambiguous, {
    title: "Mystery Booklet",
    totalPages: 6,
    mode: "live",
    callModel: async () =>
      '```json\n{"storyStartPage": 3, "storyEndPage": 6, "reason": "Pages 1-2 are notes; main narrative begins on page 3."}\n```',
  });
  assert.equal(withAi.storyStartPage, 3);
  assert.equal(withAi.source, "ai");
  assert.deepEqual(withAi.frontMatterPages, [1, 2]);

  const badAi = await analyzePdfStructure(ambiguous, {
    title: "Mystery Booklet",
    totalPages: 6,
    mode: "live",
    callModel: async () => "not valid json",
  });
  assert.equal(badAi.source, "heuristic");
  assert.ok(badAi.storyStartPage >= 1 && badAi.storyStartPage <= 6);
});
