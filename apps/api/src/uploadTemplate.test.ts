import test from "node:test";
import assert from "node:assert/strict";
import type { Book, SourcePassage } from "@book-tale/shared";
import {
  DEFAULT_UPLOAD_THESIS,
  generateUploadTemplate,
  parseTemplateResponse,
  sampleBookExcerpts,
} from "./uploadTemplate.js";

const catalog: Book[] = [
  {
    id: "on-liberty",
    title: "On Liberty",
    author: "John Stuart Mill",
    genre: "Philosophy",
    thesis: "Individual freedom should be limited only to prevent harm to others.",
    reference: "",
    source: "sample",
  },
  {
    id: "the-republic",
    title: "The Republic",
    author: "Plato",
    genre: "Philosophy",
    thesis: "A just society depends on what justice means for an individual.",
    reference: "",
    source: "sample",
  },
];

test("sampleBookExcerpts skips blank and copyright front-matter pages and caps length", () => {
  const pages: SourcePassage[] = [
    { page: 1, text: "Copyright 2024 Example Press. All rights reserved. ISBN 123-456." },
    { page: 2, text: "Table of Contents\n1. Intro\n2. Rules" },
    { page: 3, text: "Shared resources require fair rules and clear civic accountability across the entire town. ".repeat(20) },
    { page: 4, text: "During drought years, citizens debate equal rations versus allocating extra water by demonstrated need. ".repeat(15) },
    { page: 5, text: "Long-term stewardship depends on whether local councils earn trust from residents who feel excluded. ".repeat(15) },
  ];
  const sampled = sampleBookExcerpts(pages);
  assert.ok(sampled.length >= 1 && sampled.length <= 3);
  assert.ok(!sampled.some((p) => p.page === 1 || p.page === 2));
  const totalChars = sampled.reduce((sum, p) => sum + p.text.length, 0);
  assert.ok(totalChars <= 3600);
});

test("parseTemplateResponse unwraps fenced JSON and strips unknown bookIds", () => {
  const raw = [
    "```json",
    JSON.stringify({
      genre: "philosophy",
      thesis: "Communities must balance equal rules against unequal needs during scarcity.",
      starterPrompts: [
        "When should fairness mean unequal water rations rather than strict equality?",
        "Who should have authority to define which needs count as urgent?",
        "Does voluntary cooperation work once scarcity becomes permanent?",
      ],
      connections: [
        { bookId: "the-republic", theme: "Who sets fair rules" },
        { bookId: "made-up-book", theme: "Should be stripped" },
      ],
    }),
    "```",
  ].join("\n");

  const parsed = parseTemplateResponse(raw, catalog);
  assert.ok(parsed);
  assert.equal(parsed.genre, "Philosophy");
  assert.equal(parsed.starterPrompts.length, 3);
  assert.deepEqual(parsed.connections, [
    { bookId: "the-republic", theme: "Who sets fair rules" },
  ]);
});

test("parseTemplateResponse returns null for malformed JSON or missing thesis", () => {
  assert.equal(parseTemplateResponse("not json at all", catalog), null);
  assert.equal(parseTemplateResponse(JSON.stringify({ genre: "History" }), catalog), null);
});

test("generateUploadTemplate skips callModel in demo mode", async () => {
  let called = false;
  const result = await generateUploadTemplate({
    title: "Shared Garden",
    author: "QA",
    pages: [{ page: 1, text: "Substantive garden text ".repeat(20) }],
    catalogBooks: catalog,
    mode: "demo",
    callModel: async () => {
      called = true;
      return "{}";
    },
  });
  assert.equal(called, false);
  assert.equal(result.templateSource, "default");
  assert.equal(result.genre, "Uploaded PDF");
  assert.equal(result.thesis, DEFAULT_UPLOAD_THESIS);
});

test("generateUploadTemplate returns auto template on valid live model response", async () => {
  const result = await generateUploadTemplate({
    title: "Shared Garden",
    author: "QA",
    pages: [{ page: 1, text: "During drought, the council debates equal rations versus need-based access. ".repeat(6) }],
    catalogBooks: catalog,
    mode: "live",
    callModel: async () =>
      JSON.stringify({
        genre: "Civic essays",
        thesis: "Equal rations fail communities when member needs diverge sharply.",
        starterPrompts: [
          "Should equal rations yield to need during a severe drought?",
          "Who can neutrally measure which gardens have greater need?",
          "Does favoring high-need plots weaken trust in shared rules?",
        ],
        connections: [{ bookId: "on-liberty", theme: "Rules vs. autonomy" }],
      }),
  });
  assert.equal(result.templateSource, "auto");
  assert.equal(result.genre, "Civic essays");
  assert.equal(result.starterPrompts?.length, 3);
  assert.equal(result.connections?.[0]?.bookId, "on-liberty");
});

test("generateUploadTemplate falls back safely if live model throws", async () => {
  const result = await generateUploadTemplate({
    title: "Shared Garden",
    author: "QA",
    pages: [{ page: 1, text: "During drought, the council debates equal rations versus need-based access. ".repeat(6) }],
    catalogBooks: catalog,
    mode: "live",
    callModel: async () => {
      throw new Error("Simulated timeout");
    },
  });
  assert.equal(result.templateSource, "default");
  assert.equal(result.thesis, DEFAULT_UPLOAD_THESIS);
});
