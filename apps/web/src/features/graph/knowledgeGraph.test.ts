import assert from "node:assert/strict";
import test from "node:test";
import type { Book, JournalEntry } from "@book-tale/shared";
import { buildKnowledgeGraphData } from "./graphData.js";

test("buildKnowledgeGraphData deduplicates book edges and links journal entries", () => {
  const books: Book[] = [
    {
      id: "a",
      title: "Book A",
      author: "Author A",
      thesis: "Thesis A",
      reference: "Ref A",
      genre: "Philosophy",
      source: "sample",
      connections: [
        { bookId: "b", theme: "Duty" },
        { bookId: "missing", theme: "Ignored" },
      ],
    },
    {
      id: "b",
      title: "Book B",
      author: "Author B",
      thesis: "Thesis B",
      reference: "Ref B",
      genre: "Classics",
      source: "sample",
      connections: [{ bookId: "a", theme: "Duty" }],
    },
  ];
  const entries: JournalEntry[] = [
    {
      id: "j1",
      bookId: "a",
      bookTitle: "Book A",
      bookAuthor: "Author A",
      bookGenre: "Philosophy",
      thesis: "Thesis A",
      savedAt: "2026-06-01T00:00:00Z",
      mode: "demo",
      turnCount: 2,
      messages: [],
    },
  ];

  const { nodes, edges } = buildKnowledgeGraphData(books, entries);
  assert.equal(nodes.length, 3); // 2 books + 1 journal node
  assert.equal(edges.length, 2); // 1 deduped book edge + 1 journal edge
});
