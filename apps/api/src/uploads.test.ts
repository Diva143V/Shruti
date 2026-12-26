import test from "node:test";
import assert from "node:assert/strict";
import type { SourcePassage } from "@book-tale/shared";
import { classifyPdfDocument } from "./pdfDocumentKind.js";
import { selectPassages } from "./uploads.js";

test("classifyPdfDocument detects research papers from extracted headings without a model", () => {
  const pages = [
    { page: 1, text: "Urban shade and air temperature\nAbstract: We measured temperatures at 24 sites." },
    { page: 2, text: "2. Materials and methods\nWe recorded daily maximum temperatures.\n3. Results\nShaded sites were cooler." },
    { page: 8, text: "References\nSmith et al. (2020)." },
  ];
  assert.equal(classifyPdfDocument(pages, "Pilot study", "Uploaded PDF"), "research-paper");
  assert.equal(classifyPdfDocument(pages.slice(0, 1), "Pilot study", "Uploaded PDF"), "other");
  assert.equal(classifyPdfDocument([{ page: 1, text: "A Novel\nChapter One\nThe train arrived late." }], "Late Train", "Uploaded PDF"), "novel");
  assert.equal(classifyPdfDocument([{ page: 1, text: "Summary\nWeek 1 Notes\nReferences\nRead chapter 6." }], "Course Notes", "Uploaded PDF"), "other");
});

test("selectPassages avoids substring false positives like art in start or age in page", () => {
  const pages: SourcePassage[] = [
    { page: 1, text: "Start at the front page and notice every detail of the stage layout." },
    { page: 2, text: "Art transforms civic memory across generations of painters and sculptors." },
  ];
  const result = selectPassages(pages, "How does art matter in society?");
  assert.deepEqual(
    result.map((p) => p.page),
    [2]
  );
});

test("selectPassages ignores debate stopwords and returns empty when nothing topical matches", () => {
  const pages: SourcePassage[] = [
    { page: 1, text: "This book author explains on page one what readers think and mean." },
  ];
  assert.deepEqual(
    selectPassages(pages, "Do you agree or disagree with what the book says about tax rates?"),
    []
  );
});

test("selectPassages ranks higher term-frequency passages first", () => {
  const pages: SourcePassage[] = [
    { page: 1, text: "Drought appears once as a passing weather note near the valley." },
    { page: 2, text: "During drought, drought planning sets drought water rations fairly." },
  ];
  const result = selectPassages(pages, "water drought rations");
  assert.equal(result[0]?.page, 2);
});

test("selectPassages deduplicates near-identical overlapping chunks from the same page", () => {
  const shared = "Water allocation during scarcity requires transparent rules and fair civic oversight. ".repeat(14);
  const pages: SourcePassage[] = [
    { page: 1, text: shared },
    { page: 2, text: "Other neighborhoods built rainwater cisterns to survive long dry seasons." },
  ];
  const result = selectPassages(pages, "water allocation scarcity rainwater");
  const page1Hits = result.filter((chunk) => chunk.page === 1);
  assert.equal(page1Hits.length, 1);
  assert.ok(result.some((chunk) => chunk.page === 2));
});

test("selectPassages splits long pages on paragraph/sentence boundaries instead of mid-word", () => {
  const para = "Equitable reservoir stewardship demands public accounting of every seasonal release.";
  const pages: SourcePassage[] = [
    { page: 1, text: Array.from({ length: 24 }, () => para).join("\n\n") },
  ];
  const result = selectPassages(pages, "reservoir stewardship");
  assert.ok(result.length >= 1);
  for (const chunk of result) {
    assert.ok(chunk.text.startsWith("Equitable"), `Expected clean start, got: ${chunk.text.slice(0, 30)}`);
    assert.ok(chunk.text.endsWith("release."), `Expected clean end, got: ${chunk.text.slice(-30)}`);
  }
});
