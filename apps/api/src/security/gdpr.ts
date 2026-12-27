import type { AuthService } from "../auth.js";
import type { JournalStore } from "../journalStore.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import type { ProgressStore } from "../progressStore.js";
import type { FlashcardService } from "../srs/service.js";
import { deleteUpload, listUploads } from "../uploads.js";
import { clearSarvamKey } from "../userKeys.js";

export interface GdprDependencies {
  journalStore: JournalStore;
  progressStore: ProgressStore;
  flashcardService: FlashcardService;
  workflow: ReturnType<typeof createMemoryWorkflow>;
  authService?: AuthService;
}

export interface GdprExportPayload {
  schemaVersion: "1.0";
  exportedAt: string;
  user: { id: string; username: string } | null;
  journalEntries: unknown[];
  readingProgress: unknown[];
  uploads: Array<{ id: string; title: string; author: string; source: string }>;
  flashcards: unknown[];
  privacyNotes: string[];
}

export async function exportAccountData(
  owner: string,
  user: { id: string; username: string } | null,
  deps: GdprDependencies
): Promise<GdprExportPayload> {
  const [journalEntries, readingProgress, uploads, flashcards] = await Promise.all([
    deps.journalStore.list(owner),
    deps.progressStore.list ? deps.progressStore.list(owner) : Promise.resolve([]),
    listUploads(owner),
    deps.flashcardService.list(owner),
  ]);

  return {
    schemaVersion: "1.0",
    exportedAt: new Date().toISOString(),
    user: user ? { id: user.id, username: user.username } : null,
    journalEntries,
    readingProgress,
    uploads: uploads.map((u) => ({
      id: u.id,
      title: u.title,
      author: u.author,
      source: u.source,
    })),
    flashcards,
    privacyNotes: [
      "BYOK API keys are stored only as encrypted session envelopes and are never exported.",
      "Group club invite codes are never stored in plaintext and are excluded from exports.",
    ],
  };
}

export async function deleteAccountData(
  owner: string,
  deps: GdprDependencies
): Promise<{
  deletedJournalEntries: number;
  deletedProgressEntries: number;
  deletedUploads: number;
  clearedFlashcards: boolean;
  clearedMemory: boolean;
  clearedApiKey: boolean;
}> {
  // Clear memory first so a pending-save conflict cannot leave the account half-deleted.
  await deps.workflow.clear(owner);

  const [journalEntries, uploads] = await Promise.all([
    deps.journalStore.list(owner),
    listUploads(owner),
  ]);

  const [, deletedProgressEntries] = await Promise.all([
    Promise.all(journalEntries.map((entry) => deps.journalStore.remove(owner, entry.id))),
    deps.progressStore.clearOwner ? deps.progressStore.clearOwner(owner) : Promise.resolve(0),
    Promise.all(uploads.map((up) => deleteUpload(owner, up.id))),
    deps.flashcardService.clearOwner(owner),
  ]);
  clearSarvamKey(owner);

  if (deps.authService?.enabled) {
    await deps.authService.deleteAccount(owner);
  }

  return {
    deletedJournalEntries: journalEntries.length,
    deletedProgressEntries,
    deletedUploads: uploads.length,
    clearedFlashcards: true,
    clearedMemory: true,
    clearedApiKey: true,
  };
}
