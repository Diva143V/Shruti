import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type pg from "pg";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import { createPostgresUploadStore } from "../uploadStore.js";
import { saveImportedDocument, setUploadStore } from "../uploads.js";

function createPglitePoolAdapter(db: PGlite): pg.Pool {
  return {
    query: async (sql: string, params?: unknown[]) => {
      const res = await db.query(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    exec: (sql: string) => db.exec(sql),
  } as unknown as pg.Pool;
}

test("POST /api/books/import persists Markdown with metadata into Postgres upload store and makes it readable and searchable", async (t) => {
  const db = new PGlite();
  const pool = createPglitePoolAdapter(db);
  const store = await createPostgresUploadStore(pool);
  setUploadStore(store);
  t.after(async () => {
    setUploadStore(undefined);
    await db.close();
  });

  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow, { dbReady: true });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const longPageOnePadding = "Reflection on patience and disciplined inquiry. ".repeat(35);
  const markdown = [
    "# Opening Reflection",
    longPageOnePadding,
    "Quixotism appears past character 1300 on page one and must still be indexed.",
    "",
    "# Second Chapter",
    "Zymurgy and stoic equanimity appear nowhere else in the curated catalog.",
  ].join("\n");

  const form = new FormData();
  form.append("file", new Blob([markdown], { type: "text/markdown" }), "field-notes.md");
  form.append("title", "Annotated Field Notes");
  form.append("author", "Meera Rao");
  form.append("section", "Philosophy Notes");

  const importRes = await fetch(`${base}/api/books/import`, {
    method: "POST",
    body: form,
  });
  assert.equal(importRes.status, 201);
  const cookie = importRes.headers.get("set-cookie")?.split(";")[0] ?? "";
  const imported = (await importRes.json()) as {
    book: {
      id: string;
      title: string;
      author: string;
      uploadSection: string;
      hasPdfBinary: boolean;
    };
    chunks: Array<{ id: string; bookId: string }>;
  };

  assert.match(imported.book.id, /^[a-f0-9-]{36}$/);
  assert.equal(imported.book.title, "Annotated Field Notes");
  assert.equal(imported.book.author, "Meera Rao");
  assert.equal(imported.book.uploadSection, "Philosophy Notes");
  assert.equal(imported.book.hasPdfBinary, false);
  assert.ok(imported.chunks.length > 0);
  assert.ok(imported.chunks.every((chunk) => chunk.bookId === imported.book.id));
  assert.ok(imported.chunks.every((chunk) => chunk.id.startsWith(`${imported.book.id}:chunk:`)));

  // Immediately visible in Library
  const booksRes = await fetch(`${base}/api/books`, { headers: { Cookie: cookie } });
  assert.equal(booksRes.status, 200);
  const library = (await booksRes.json()) as Array<{ id: string; title: string }>;
  assert.ok(library.some((b) => b.id === imported.book.id && b.title === "Annotated Field Notes"));

  // Immediately readable in Reader
  const readingRes = await fetch(`${base}/api/books/${imported.book.id}/reading`, {
    headers: { Cookie: cookie },
  });
  assert.equal(readingRes.status, 200);
  const reading = (await readingRes.json()) as { pages: Array<{ page: number; text: string }> };
  assert.equal(reading.pages.length, 2);
  assert.match(reading.pages[1].text, /Zymurgy/);

  // Immediately searchable by unique body text on page 2
  const searchRes = await fetch(`${base}/api/search?q=Zymurgy&limit=5`, {
    headers: { Cookie: cookie },
  });
  assert.equal(searchRes.status, 200);
  const search = (await searchRes.json()) as {
    hits: Array<{ kind: string; bookId: string; page?: number; snippet: string }>;
  };
  assert.ok(
    search.hits.some(
      (hit) =>
        hit.bookId === imported.book.id &&
        hit.kind === "passage" &&
        hit.page === 2 &&
        /Zymurgy/i.test(hit.snippet)
    )
  );

  // Page-1 keyword past char 1200 must also be searchable.
  const deepSearchRes = await fetch(`${base}/api/search?q=Quixotism&limit=5`, {
    headers: { Cookie: cookie },
  });
  assert.equal(deepSearchRes.status, 200);
  const deepSearch = (await deepSearchRes.json()) as {
    hits: Array<{ kind: string; bookId: string; page?: number }>;
  };
  assert.ok(
    deepSearch.hits.some(
      (hit) => hit.bookId === imported.book.id && hit.kind === "passage" && hit.page === 1
    )
  );

  // Reserved section name rejected with 400
  const badForm = new FormData();
  badForm.append("file", new Blob([markdown], { type: "text/markdown" }), "bad.md");
  badForm.append("section", "Unfiled");
  const badRes = await fetch(`${base}/api/books/import`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: badForm,
  });
  assert.equal(badRes.status, 400);

  // Duplicate metadata field rejected with 400
  const dupForm = new FormData();
  dupForm.append("file", new Blob([markdown], { type: "text/markdown" }), "dup.md");
  dupForm.append("title", "First");
  dupForm.append("title", "Second");
  const dupRes = await fetch(`${base}/api/books/import`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: dupForm,
  });
  assert.equal(dupRes.status, 400);

  // Sparse blank pages are renumbered contiguously so structure.storyEndPage matches.
  const sparseBook = await saveImportedDocument("sparse-owner", {
    format: "markdown",
    title: "Sparse Notes",
    author: "Tester",
    wordCount: 5,
    pages: [
      { page: 1, text: "   " },
      { page: 2, text: "Contiguous page numbering holds." },
    ],
  });
  assert.equal(sparseBook.pageCount, 1);
  assert.equal(sparseBook.structure?.storyStartPage, 1);
  assert.equal(sparseBook.structure?.storyEndPage, 1);

  // Deleting removes it cleanly
  const delRes = await fetch(`${base}/api/books/${imported.book.id}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(delRes.status, 200);
});

test("POST /api/books/upload still rejects extra multipart form fields while /api/books/import works in zero-DB mode", async (t) => {
  const tempDir = await mkdtemp(join(tmpdir(), "shruti-upload-fallback-"));
  const prevUploadDir = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = tempDir;
  setUploadStore(undefined);
  t.after(async () => {
    process.env.UPLOAD_DIR = prevUploadDir;
    await rm(tempDir, { recursive: true, force: true });
  });

  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  // PDF upload still rejects unexpected text fields (fields: 0)
  const pdfForm = new FormData();
  pdfForm.append("file", new Blob(["%PDF-1.4\n"], { type: "application/pdf" }), "sample.pdf");
  pdfForm.append("section", "Ignored");
  const pdfRes = await fetch(`${base}/api/books/upload`, { method: "POST", body: pdfForm });
  assert.equal(pdfRes.status >= 400 && pdfRes.status < 500, true);

  // Zero-DB filesystem fallback persists imported documents and serves them in Library/Reader.
  const mdForm = new FormData();
  mdForm.append(
    "file",
    new Blob(["# Offline Note\nPersisted on local filesystem fallback."], {
      type: "text/markdown",
    }),
    "offline.md"
  );
  const importRes = await fetch(`${base}/api/books/import`, { method: "POST", body: mdForm });
  assert.equal(importRes.status, 201);
  const cookie = importRes.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { book } = (await importRes.json()) as { book: { id: string } };

  const booksRes = await fetch(`${base}/api/books`, { headers: { Cookie: cookie } });
  const library = (await booksRes.json()) as Array<{ id: string }>;
  assert.ok(library.some((entry) => entry.id === book.id));
  const readingRes = await fetch(`${base}/api/books/${book.id}/reading`, {
    headers: { Cookie: cookie },
  });
  assert.equal(readingRes.status, 200);
});
