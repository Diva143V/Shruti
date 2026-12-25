import test from "node:test";
import assert from "node:assert/strict";
import type { SourcePassage } from "@book-tale/shared";
import { selectPassages } from "./uploads.js";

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
