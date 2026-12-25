import test from "node:test";
import assert from "node:assert/strict";
import {
  extractCitedPages,
  extractQuotes,
  verifyReply,
  detectSycophancy,
} from "./grounding.js";
import type { SourcePassage } from "@book-tale/shared";

const sampleSources: SourcePassage[] = [
  {
    page: 1,
    text: "A town shares a garden. The council argues that shared resources require responsibility and fair access.",
  },
  {
    page: 2,
    text: "During a drought, the council proposes equal water rations. Others argue that gardens with greater need should receive additional water.",
  },
];

test("extractCitedPages parses single, abbreviated, and ranged page references", () => {
  assert.deepEqual(
    extractCitedPages("On PDF page 2 and p. 1, as well as pp. 3-5 and [p. 2]."),
    [1, 2, 3, 4, 5]
  );
  assert.deepEqual(extractCitedPages("No page reference here at all."), []);
});

test("extractQuotes ignores short emphasis words and captures verbatim spans", () => {
  const quotes = extractQuotes(
    'She said "fair" and quoted “shared resources require responsibility” verbatim.'
  );
  assert.deepEqual(quotes, ["shared resources require responsibility"]);
});

test("verifyReply marks valid PDF citations and verbatim quote as grounded", () => {
  const reply =
    'On PDF page 2, the passage notes that "the council proposes equal water rations." Should urgency override equal rations?';
  const result = verifyReply(reply, sampleSources, true);
  assert.equal(result.status, "grounded");
  assert.deepEqual(result.verifiedPages, [2]);
  assert.deepEqual(result.unverifiedPages, []);
  assert.deepEqual(result.flaggedQuotes, []);
  assert.equal(result.insufficientEvidence, false);
});

test("verifyReply flags invented page numbers and fabricated quotes", () => {
  const reply =
    'On page 9, the author states "every gardener voted to abolish water rations immediately." Do you agree?';
  const result = verifyReply(reply, sampleSources, true);
  assert.equal(result.status, "unverified_citations");
  assert.deepEqual(result.unverifiedPages, [9]);
  assert.equal(result.flaggedQuotes.length, 1);
});

test("verifyReply detects INSUFFICIENT_EVIDENCE when an uploaded PDF has no retrieved passages", () => {
  const reply =
    "I don't have enough evidence in the supplied PDF passages to answer that claim. Which chapter or term should we inspect?";
  const result = verifyReply(reply, [], true);
  assert.equal(result.status, "insufficient_evidence");
  assert.equal(result.insufficientEvidence, true);
});

test("verifyReply returns no_source_pdf for curated sample books without hallucinated pages", () => {
  const result = verifyReply(
    "Freedom carries tradeoffs when private choices affect others. Where would you draw that line?",
    [],
    false
  );
  assert.equal(result.status, "no_source_pdf");
  assert.deepEqual(result.unverifiedPages, []);
});

test("verifyReply flags invented page numbers even on curated sample books", () => {
  const result = verifyReply(
    "On page 42, Mill rejects every social norm outright. Is that convincing?",
    [],
    false
  );
  assert.equal(result.status, "unverified_citations");
  assert.deepEqual(result.unverifiedPages, [42]);
});

test("detectSycophancy catches flattery openers without flagging neutral restatements", () => {
  assert.ok(
    detectSycophancy("Great point! You're absolutely right that freedom has limits.").length >= 2
  );
  assert.deepEqual(
    detectSycophancy("Delay can carry a real cost when a decision is urgent. Which choices qualify?"),
    []
  );
});
