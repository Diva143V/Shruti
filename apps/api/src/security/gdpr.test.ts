import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import type { ProgressStore } from "../progressStore.js";
import { createFlashcardService } from "../srs/service.js";
import { setSarvamKey } from "../userKeys.js";
import { deleteAccountData } from "./gdpr.js";
import type { AuthService } from "../auth.js";

test("GDPR export excludes secrets and DELETE /api/account deletes reading progress and requires confirmation", async (t) => {
  const progressByOwner = new Map<
    string,
    Array<{
      bookId: string;
      currentPage: number;
      totalPages: number;
      completed: boolean;
      updatedAt: string;
    }>
  >();
  const progressStore: ProgressStore = {
    persistent: true,
    async get(owner, bookId) {
      return progressByOwner.get(owner)?.find((p) => p.bookId === bookId) ?? null;
    },
    async list(owner) {
      return progressByOwner.get(owner) ?? [];
    },
    async save(owner, bookId, input) {
      const entry = { bookId, ...input, updatedAt: new Date().toISOString() };
      progressByOwner.set(owner, [entry]);
      return entry;
    },
    async clearOwner(owner) {
      const count = progressByOwner.get(owner)?.length ?? 0;
      progressByOwner.delete(owner);
      return count;
    },
  };

  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const flashcardService = createFlashcardService();
  const app = createApp(config, workflow, { flashcardService, progressStore });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  // Prime a session cookie, a flashcard, and reading progress.
  const cardRes = await fetch(`${base}/api/flashcards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bookId: "gita", front: "Q", back: "A" }),
  });
  const cookie = cardRes.headers.get("set-cookie")?.split(";")[0] ?? "";
  const ownerId = cookie.split("=")[1] ?? "";
  setSarvamKey(ownerId, "sk_secret_should_never_export");
  await progressStore.save(ownerId, "gita", { currentPage: 4, totalPages: 12, completed: false });

  const exportRes = await fetch(`${base}/api/account/export`, { headers: { Cookie: cookie } });
  assert.equal(exportRes.status, 200);
  const text = await exportRes.text();
  assert.equal(text.includes("sk_secret_should_never_export"), false);
  const payload = JSON.parse(text) as {
    flashcards: unknown[];
    readingProgress: unknown[];
    privacyNotes: string[];
  };
  assert.equal(payload.flashcards.length, 1);
  assert.equal(payload.readingProgress.length, 1);
  assert.ok(payload.privacyNotes.length >= 1);

  const badDel = await fetch(`${base}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ confirm: "WRONG" }),
  });
  assert.equal(badDel.status, 400);

  const okDel = await fetch(`${base}/api/account`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ confirm: "DELETE_MY_ACCOUNT" }),
  });
  assert.equal(okDel.status, 200);
  const delBody = (await okDel.json()) as { summary: { deletedProgressEntries: number } };
  assert.equal(delBody.summary.deletedProgressEntries, 1);
  assert.equal((await flashcardService.list(ownerId)).length, 0);
  assert.equal((await progressStore.list!(ownerId)).length, 0);
});

test("deleteAccountData removes the signed-in auth account after wiping reading data", async () => {
  const deletedUsers: string[] = [];
  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const flashcardService = createFlashcardService();
  const authService = {
    enabled: true,
    async deleteAccount(userId: string) {
      deletedUsers.push(userId);
    },
  } as AuthService;

  await deleteAccountData("user-42", {
    journalStore: {
      persistent: false,
      async list() {
        return [];
      },
      async upsert(_owner, entry) {
        return entry;
      },
      async updateNote() {
        return undefined;
      },
      async remove() {
        return false;
      },
    },
    progressStore: {
      persistent: false,
      async get() {
        return null;
      },
      async save() {
        throw new Error("unused");
      },
    },
    flashcardService,
    workflow,
    authService,
  });

  assert.deepEqual(deletedUsers, ["user-42"]);
  await workflow.stop();
});
