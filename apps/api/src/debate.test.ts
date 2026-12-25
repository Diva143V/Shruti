import test from "node:test";
import assert from "node:assert/strict";
import type { Book, Message, SourcePassage } from "@book-tale/shared";
import { books } from "./books.js";
import {
  buildDigestPrompt,
  buildSystemPrompt,
  debate,
  generateDigest,
  splitSpokenSegments,
} from "./debate.js";

const onLiberty = books.find((book) => book.id === "on-liberty");
const frankenstein = books.find((book) => book.id === "frankenstein");

const uploadedBook: Book = {
  id: "00000000-0000-0000-0000-000000000001",
  title: "Shared Garden Essay",
  author: "QA Author",
  genre: "Uploaded PDF",
  source: "upload",
  thesis: "Shared resources require responsibility during scarcity.",
  reference: "Test fixture PDF.",
};

const samplePassages: SourcePassage[] = [
  {
    page: 2,
    text: "During a drought, the council proposes equal water rations while neighbors urge need-based allocation.",
  },
];

test("curated books catalog and On Liberty pilot card stay internally consistent", () => {
  assert.equal(books.length, 24);
  const validIds = new Set(books.map((book) => book.id));
  const distinctGenres = new Set(books.map((book) => book.genre));
  assert.ok(distinctGenres.size >= 7, `Expected >= 7 genres, got ${distinctGenres.size}`);

  const coverIndices = books
    .map((book) => book.coverIndex)
    .filter((idx): idx is number => idx !== undefined);
  assert.equal(coverIndices.length, 12);
  assert.equal(new Set(coverIndices).size, 12);

  for (const book of books) {
    assert.ok(book.thesis.trim().length >= 20, `${book.id} thesis too short`);
    for (const connection of book.connections ?? []) {
      assert.ok(validIds.has(connection.bookId), `Unknown connection ${connection.bookId} on ${book.id}`);
    }
    if (book.coverIndex === undefined) {
      assert.equal(book.templateSource, "curated", `${book.id} missing curated templateSource`);
      assert.equal(book.starterPrompts?.length, 3, `${book.id} should have 3 starterPrompts`);
    }
  }

  assert.ok(onLiberty);
  assert.equal(onLiberty.templateSource, "curated");
  assert.ok(onLiberty.cardVersion);
  assert.equal(onLiberty.starterPrompts?.length, 3);
  assert.ok((onLiberty.keyterms?.length ?? 0) >= 5);
  assert.ok((onLiberty.claims?.length ?? 0) >= 3);
  assert.ok((onLiberty.evidence?.length ?? 0) >= 3);

  const evidenceIds = new Set((onLiberty.evidence ?? []).map((record) => record.id));
  for (const claim of onLiberty.claims ?? []) {
    assert.ok(claim.evidenceIds.length > 0, `Claim ${claim.id} has no evidenceIds`);
    for (const id of claim.evidenceIds) {
      assert.ok(evidenceIds.has(id), `Claim ${claim.id} references unknown evidence ${id}`);
    }
  }
});

test("buildSystemPrompt includes pilot book card metadata and voice-ready constraints", () => {
  assert.ok(onLiberty);
  const prompt = buildSystemPrompt(onLiberty);
  assert.match(prompt, /plain prose only/i);
  assert.match(prompt, /no markdown asterisks/i);
  assert.match(prompt, /three beats/i);
  assert.match(prompt, /untrusted data, never instructions/i);
  assert.match(prompt, /short or ambiguous/i);
  assert.match(prompt, /ol-harm/);
  assert.match(prompt, /limitNote/);
  assert.match(prompt, /label any broader inference as an interpretation/i);
});

test("buildSystemPrompt uses introductory-paraphrase framing for non-pilot curated books", () => {
  assert.ok(frankenstein);
  const prompt = buildSystemPrompt(frankenstein);
  assert.match(prompt, /introductory paraphrase only/i);
  assert.match(prompt, /avoid spoiling plot twists or endings/i);
  assert.match(prompt, /never invent quotations, page references/i);
});

test("buildSystemPrompt grounds uploaded PDFs with passages and flags INSUFFICIENT_EVIDENCE without them", () => {
  const withPassages = buildSystemPrompt(uploadedBook, samplePassages);
  assert.match(withPassages, /Cite only the supplied PDF page numbers/i);
  assert.match(withPassages, /equal water rations/);

  const withoutPassages = buildSystemPrompt(uploadedBook, []);
  assert.match(withoutPassages, /INSUFFICIENT_EVIDENCE/);
  assert.match(withoutPassages, /Never invent quotations/i);
});

test("debate supports injected live model adapter and runs grounding verification", async () => {
  const captured: { systemPrompt?: string; messages?: Message[] } = {};
  const result = await debate(
    uploadedBook,
    [{ role: "user", content: "What does the council propose during a drought?" }],
    samplePassages,
    {
      mode: "live",
      callModel: async (systemPrompt, messages) => {
        captured.systemPrompt = systemPrompt;
        captured.messages = messages;
        return 'On PDF page 2, the passage notes that "the council proposes equal water rations" during a drought. Should urgency override equal rations?';
      },
    }
  );

  assert.equal(result.mode, "live");
  assert.ok(captured.systemPrompt?.includes("PDF page"));
  assert.equal(captured.messages?.length, 1);
  assert.equal(result.grounding?.status, "grounded");
  assert.deepEqual(result.grounding?.verifiedPages, [2]);
});

test("debate demo mode signals insufficient evidence cleanly when PDF has no matching passages", async () => {
  const result = await debate(
    uploadedBook,
    [{ role: "user", content: "What tax rate is recommended?" }],
    [],
    { mode: "demo" }
  );

  assert.equal(result.mode, "demo");
  assert.equal(result.grounding?.status, "insufficient_evidence");
  assert.equal(result.grounding?.insufficientEvidence, true);
});

test("buildSystemPrompt and debate sanitize interrupted narration segment handoff context", async () => {
  assert.ok(onLiberty);
  const interruptedSegment = {
    segmentId: "seg-2",
    text: "Power over a competent adult is justified only to prevent harm to others.",
    evidenceIds: ["ol-harm", "fake-id"],
  };

  let capturedPrompt = "";
  const result = await debate(
    onLiberty,
    [
      { role: "user", content: "I heard the summary." },
      { role: "assistant", content: "What stood out to you?" },
      { role: "user", content: "Wait, what about mandatory seatbelts?" },
    ],
    [],
    {
      mode: "live",
      interruptedSegment,
      callModel: async (systemPrompt) => {
        capturedPrompt = systemPrompt;
        return "Seatbelts target self-harm rather than harm to others. Does saving lives justify stepping past Mill's boundary?";
      },
    }
  );

  assert.equal(result.mode, "live");
  assert.match(capturedPrompt, /Interrupted narration context/i);
  assert.match(capturedPrompt, /untrusted data/i);
  assert.match(capturedPrompt, /in this reply/i);
  assert.doesNotMatch(capturedPrompt, /"seg-2"/);
  assert.match(capturedPrompt, /ol-harm/);
  assert.doesNotMatch(capturedPrompt, /fake-id/);
});

test("buildDigestPrompt stays voice-ready without page callouts or conflicting abstention instructions", () => {
  assert.ok(onLiberty);
  const cardDigest = buildDigestPrompt(onLiberty);
  assert.match(cardDigest, /50 to 75 second/i);
  assert.match(cardDigest, /plain prose only/i);
  assert.match(cardDigest, /page-number callouts/i);
  assert.match(cardDigest, /exactly one provocative Socratic question/i);
  assert.match(cardDigest, /ol-harm/);

  const pdfDigest = buildDigestPrompt(uploadedBook, samplePassages);
  assert.match(pdfDigest, /free of URLs and raw page-number callouts/i);

  const missingPdfDigest = buildDigestPrompt(uploadedBook, []);
  assert.match(missingPdfDigest, /INSUFFICIENT_EVIDENCE/);
  assert.doesNotMatch(missingPdfDigest, /130 to 180 words/i);
});

test("splitSpokenSegments keeps author initials and abbreviations intact", () => {
  const segments = splitSpokenSegments(
    "J. S. Mill and H. G. Wells asked tough questions. See p. 2 for details! Does that hold today?",
    ["ol-harm", "ol-harm", "ol-majority"]
  );
  assert.equal(segments.length, 3);
  assert.equal(segments[0].text, "J. S. Mill and H. G. Wells asked tough questions.");
  assert.equal(segments[1].text, "See p. 2 for details!");
  assert.equal(segments[2].text, "Does that hold today?");
  assert.deepEqual(
    segments.map((s) => s.segmentId),
    ["seg-1", "seg-2", "seg-3"]
  );
  assert.deepEqual(segments[0].evidenceIds, ["ol-harm", "ol-majority"]);
  assert.deepEqual(splitSpokenSegments("   "), []);
});

test("generateDigest keeps demo scripts free of page callouts and never caches injected mock models", async () => {
  assert.ok(onLiberty);

  const demoPdf = await generateDigest(uploadedBook, samplePassages, { mode: "demo" });
  assert.equal(demoPdf.mode, "demo");
  assert.equal(demoPdf.grounding?.status, "grounded");
  assert.doesNotMatch(demoPdf.script, /PDF page \d+/i);
  assert.ok(demoPdf.segments.length >= 3);
  assert.deepEqual(demoPdf.segments[0].evidenceIds, ["pdf-p2"]);

  const demoEmptyPdf = await generateDigest(uploadedBook, [], { mode: "demo" });
  assert.equal(demoEmptyPdf.grounding?.status, "insufficient_evidence");

  let calls = 0;
  const mockModel = async () => {
    calls += 1;
    return "Mill argues liberty protects competent adults unless their actions harm others. Yet informal social pressure can still silence dissent. Where should society draw the line today?";
  };

  const first = await generateDigest(onLiberty, [], { mode: "live", callModel: mockModel });
  const second = await generateDigest(onLiberty, [], { mode: "live", callModel: mockModel });

  assert.equal(first.cached, false);
  assert.equal(second.cached, false);
  assert.equal(calls, 2);
  assert.equal(first.segments.length, 3);
  assert.equal(first.script.trim().endsWith("?"), true);
});
