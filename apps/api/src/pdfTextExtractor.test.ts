import test from "node:test";
import assert from "node:assert/strict";
import type { SourcePassage } from "@book-tale/shared";
import {
  cleanTextForSpeech,
  extractTextFromRuns,
  groupRunsIntoLines,
  stripRepeatedHeadersFooters,
  type PositionedRun,
} from "./pdfTextExtractor.js";

const run = (str: string, x: number, y: number, width = str.length * 6, fontSize = 12): PositionedRun => ({
  str,
  x,
  y,
  width,
  height: fontSize,
  fontSize,
});

test("groupRunsIntoLines keeps kerning-split characters intact and separates real words", () => {
  const lines = groupRunsIntoLines([
    run("T", 50, 700, 6),
    run("h", 56.5, 700, 6),
    run("e", 62.8, 700, 6),
    run("story", 74, 700, 28),
    run("begins", 108, 700, 34),
    run(".", 142.2, 700, 3),
  ]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, "The story begins.");
});

test("extractTextFromRuns unwraps soft line breaks, de-hyphenates, and fixes Latin ligatures", () => {
  const text = extractTextFromRuns(
    [
      run("The \uFB01rst morning brought a long con-", 50, 700, 220),
      run("versation across the courtyard.", 50, 686, 175),
      run("Mid-", 50, 672, 24),
      run("Century design stayed intact.", 76, 672, 160),
      // Extra paragraph gap (> 1.55x line height)
      run("Second paragraph starts clearly here.", 50, 640, 210),
    ],
    600,
  );

  assert.equal(
    text,
    "The first morning brought a long conversation across the courtyard. Mid-Century design stayed intact.\n\nSecond paragraph starts clearly here.",
  );
});

test("extractTextFromRuns preserves Indic ZWJ/ZWNJ characters", () => {
  const indic = "സമാ\u200Dധാ\u200Cനം";
  const text = extractTextFromRuns([run(indic, 50, 700, 80)], 600);
  assert.equal(text, indic);
});

test("extractTextFromRuns reads 2-column academic layouts column-by-column beneath full-width title", () => {
  const runs: PositionedRun[] = [
    // Full-width title spanning both columns
    run("A Study of Urban Canopy and Cooling", 80, 760, 440, 18),
    // Interleaved PDF stream order (left and right lines on same Y)
    run("Left line one explores shade trees", 50, 700, 190),
    run("Right line one measures evening air", 330, 700, 195),
    run("Left line two covers narrow lanes", 50, 686, 185),
    run("Right line two compares brick walls", 330, 686, 195),
    run("Left line three tracks water use", 50, 672, 180),
    run("Right line three summarizes plots", 330, 672, 190),
    run("Left line four finishes column A.", 50, 658, 185),
    run("Right line four finishes column B.", 330, 658, 190),
  ];

  const text = extractTextFromRuns(runs, 600);
  const leftIdx = text.indexOf("Left line one");
  const leftEndIdx = text.indexOf("Left line four");
  const rightIdx = text.indexOf("Right line one");
  assert.ok(text.startsWith("A Study of Urban Canopy and Cooling"));
  assert.ok(leftIdx > 0 && leftEndIdx > leftIdx && rightIdx > leftEndIdx, `Expected column reading order, got:\n${text}`);
});

test("stripRepeatedHeadersFooters removes running headers, footers, and bare page numbers", () => {
  const pages: SourcePassage[] = [1, 2, 3, 4, 5].map((num) => ({
    page: num,
    text: `THE GLASS COURTYARD\n\nStory content for page ${num} continues naturally across this paragraph.\n\nPage ${num} of 5`,
  }));

  const cleaned = stripRepeatedHeadersFooters(pages);
  assert.equal(cleaned.length, 5);
  for (const page of cleaned) {
    assert.ok(!page.text.includes("THE GLASS COURTYARD"));
    assert.ok(!/Page \d+ of 5/.test(page.text));
    assert.ok(page.text.startsWith(`Story content for page ${page.page}`));
  }
});

test("cleanTextForSpeech smooths line wraps, strips citation brackets, and drops page labels", () => {
  const raw = "He walked down-\nstairs quietly [12].\nPage 4 of 120\n\nNext paragraph begins here [1, 3].";
  const cleaned = cleanTextForSpeech(raw);
  assert.equal(cleaned, "He walked downstairs quietly.\n\nNext paragraph begins here.");
});
