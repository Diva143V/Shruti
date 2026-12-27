import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import JSZip from "jszip";
import type pg from "pg";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { runMigrations } from "../db/migrator.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import { buildObsidianExportZip } from "./obsidianExport.js";
import { createPostgresFlashcardStore } from "./postgresStore.js";
import { createFlashcardService } from "./service.js";

function createPglitePoolAdapter(db: PGlite): pg.Pool {
  const query = async (
    sqlOrConfig: string | { text: string; values?: unknown[]; rowMode?: string },
    params?: unknown[]
  ) => {
    const text = typeof sqlOrConfig === "string" ? sqlOrConfig : sqlOrConfig.text;
    const values = params ?? (typeof sqlOrConfig === "string" ? undefined : sqlOrConfig.values);
    const rowMode = typeof sqlOrConfig === "string" ? undefined : sqlOrConfig.rowMode;
    const result = await db.query(
      text,
      values,
      rowMode === "array" ? { rowMode: "array" } : undefined
    );
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  };
  return {
    query,
    exec: (sql: string) => db.exec(sql),
  } as unknown as pg.Pool;
}

test("createFlashcardService schedules FSRS reviews and buildObsidianExportZip emits markdown vault", async () => {
  const service = createFlashcardService();
  const baseTime = new Date("2026-06-01T12:00:00Z");

  const created = await service.create("owner-1", {
    bookId: "bhagavad-gita",
    front: "What is Nishkama Karma?",
    back: "Action performed faithfully without clinging to outcomes.",
    sourcePage: 12,
    now: baseTime,
  });
  assert.equal(created.reps, 0);

  const dueBefore = await service.list("owner-1", { dueOnly: true, now: baseTime });
  assert.equal(dueBefore.length, 1);

  const reviewed = await service.review("owner-1", created.id, 4, baseTime);
  assert.ok(reviewed);
  assert.equal(reviewed.reps, 1);
  assert.ok(new Date(reviewed.dueAt).getTime() > baseTime.getTime());

  const zipBytes = await buildObsidianExportZip({
    journalEntries: [
      {
        id: "abcdef12-0000-0000-0000-000000000000",
        bookId: "bhagavad-gita",
        bookTitle: "Bhagavad Gita",
        bookAuthor: "Vyasa",
        bookGenre: "Philosophy",
        thesis: "Selfless duty liberates the actor.",
        savedAt: baseTime.toISOString(),
        mode: "demo",
        turnCount: 1,
        messages: [{ role: "user", content: "Is detachment truly humane?" }],
      },
    ],
    flashcards: [reviewed],
    exportedAt: baseTime.toISOString(),
  });

  const loaded = await JSZip.loadAsync(zipBytes);
  const indexMd = await loaded.file("Shruti-Vault/INDEX.md")?.async("string");
  assert.ok(indexMd);
  assert.match(indexMd, /\[\[Journal\/Bhagavad Gita - abcdef12\|Bhagavad Gita\]\]/);
  assert.match(indexMd, /\[\[Flashcards\/bhagavad-gita\|bhagavad-gita\]\]/);
});

test("SRS HTTP endpoints support CRUD, review, and Obsidian ZIP download", async (t) => {
  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const createRes = await fetch(`${base}/api/flashcards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bookId: "meditations",
      front: "What is within our control?",
      back: "Judgments, impulses, desires, and aversions.",
    }),
  });
  assert.equal(createRes.status, 201);
  const cookie = createRes.headers.get("set-cookie")?.split(";")[0] ?? "";
  const { flashcard } = (await createRes.json()) as { flashcard: { id: string } };

  const reviewRes = await fetch(`${base}/api/flashcards/${flashcard.id}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ rating: 3 }),
  });
  assert.equal(reviewRes.status, 200);

  const exportRes = await fetch(`${base}/api/export/obsidian`, {
    headers: { Cookie: cookie },
  });
  assert.equal(exportRes.status, 200);
  assert.match(exportRes.headers.get("content-type") ?? "", /application\/zip/);
  const buf = new Uint8Array(await exportRes.arrayBuffer());
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);

  const delRes = await fetch(`${base}/api/flashcards/${flashcard.id}`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(delRes.status, 200);
});

test("createPostgresFlashcardStore persists FSRS state across restarts on PGlite + migrations and feeds Obsidian export", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const pool = createPglitePoolAdapter(db);

  const migrationResult = await runMigrations(
    pool as unknown as Parameters<typeof runMigrations>[0]
  );
  assert.ok(migrationResult.applied.includes("0002_v2_features.sql"));
  assert.ok(migrationResult.applied.includes("0003_flashcard_fsrs_fields.sql"));

  const store1 = await createPostgresFlashcardStore(pool);
  assert.equal(store1.persistent, true);
  const service1 = createFlashcardService(store1);
  const baseTime = new Date("2026-07-01T10:00:00.000Z");

  const created = await service1.create("reader-pg", {
    bookId: "bhagavad-gita",
    front: "Why does Krishna warn against clinging to fruits of action?",
    back: "Attachment destabilizes equanimity and corrupts duty.",
    sourcePage: 18,
    now: baseTime,
  });
  const reviewed = await service1.review("reader-pg", created.id, 3, baseTime);
  assert.ok(reviewed);
  assert.equal(reviewed.reps, 1);

  // Re-open store against the same PGlite DB to confirm true durability.
  const store2 = await createPostgresFlashcardStore(pool);
  const service2 = createFlashcardService(store2);
  const loaded = await service2.list("reader-pg", { bookId: "bhagavad-gita" });
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, created.id);
  assert.equal(loaded[0].sourcePage, 18);
  assert.equal(loaded[0].reps, 1);
  assert.equal(loaded[0].state, reviewed.state);
  assert.equal(loaded[0].scheduledDays, reviewed.scheduledDays);
  assert.equal(loaded[0].learningSteps, reviewed.learningSteps);
  assert.equal(loaded[0].stability, reviewed.stability);
  assert.equal(loaded[0].difficulty, reviewed.difficulty);
  assert.equal(loaded[0].dueAt, reviewed.dueAt);
  assert.equal(loaded[0].lastReviewedAt, baseTime.toISOString());

  // dueOnly excludes the future-scheduled card at baseTime, includes it far in the future.
  const dueNow = await service2.list("reader-pg", { dueOnly: true, now: baseTime });
  assert.equal(dueNow.length, 0);
  const dueLater = await service2.list("reader-pg", {
    dueOnly: true,
    now: new Date(new Date(reviewed.dueAt).getTime() + 1000),
  });
  assert.equal(dueLater.length, 1);

  // Owner isolation check.
  const otherOwner = await service2.list("different-reader");
  assert.equal(otherOwner.length, 0);

  // HTTP + Obsidian ZIP export backed by Postgres/PGlite store.
  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow, { flashcardService: service2, dbReady: true });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const postRes = await fetch(`${base}/api/flashcards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bookId: "on-liberty",
      front: "What is the harm principle?",
      back: "Power may be exercised over someone only to prevent harm to others.",
    }),
  });
  assert.equal(postRes.status, 201);
  const cookie = postRes.headers.get("set-cookie")?.split(";")[0] ?? "";

  const listRes = await fetch(`${base}/api/flashcards`, { headers: { Cookie: cookie } });
  const listJson = (await listRes.json()) as { persistent: boolean; flashcards: unknown[] };
  assert.equal(listJson.persistent, true);
  assert.equal(listJson.flashcards.length, 1);

  const exportRes = await fetch(`${base}/api/export/obsidian`, { headers: { Cookie: cookie } });
  assert.equal(exportRes.status, 200);
  const zip = await JSZip.loadAsync(new Uint8Array(await exportRes.arrayBuffer()));
  const cardMd = await zip.file("Shruti-Vault/Flashcards/on-liberty.md")?.async("string");
  assert.ok(cardMd);
  assert.match(cardMd, /What is the harm principle\?/);

  assert.equal(await service2.remove("reader-pg", created.id), true);
  assert.equal(await service2.remove("reader-pg", created.id), false);
  await service2.clearOwner("reader-pg");
  assert.equal((await service2.list("reader-pg")).length, 0);
});
