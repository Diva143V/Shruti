import type { JournalEntry } from "@book-tale/shared";

const LEGACY_STORAGE_KEY = "book-tale.journal.v1";
const STORAGE_KEY_PREFIX = "book-tale.journal.v2.";
const SYNC_KEY_PREFIX = "book-tale.journal.sync.v1.";
const MAX_ENTRIES = 50;

export interface JournalSyncState {
  dirtyIds: string[];
  deletedIds: string[];
}

let activeJournalUserId: string | null = null;

export function setJournalStorageUser(userId: string | null): void {
  activeJournalUserId = userId;
}

function currentStorageKey(): string {
  return activeJournalUserId ? `${STORAGE_KEY_PREFIX}${activeJournalUserId}` : LEGACY_STORAGE_KEY;
}

function currentSyncKey(): string {
  return `${SYNC_KEY_PREFIX}${activeJournalUserId ?? "anon"}`;
}

function readRaw(): JournalEntry[] {
  try {
    const raw = window.localStorage.getItem(currentStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is JournalEntry =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.bookId === "string" &&
        typeof item.bookTitle === "string" &&
        Array.isArray(item.messages)
    );
  } catch {
    return [];
  }
}

function writeRaw(entries: JournalEntry[]): void {
  try {
    window.localStorage.setItem(currentStorageKey(), JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function readJournalSyncState(): JournalSyncState {
  try {
    const raw = window.localStorage.getItem(currentSyncKey());
    if (!raw) return { dirtyIds: [], deletedIds: [] };
    const parsed = JSON.parse(raw) as Partial<JournalSyncState>;
    return {
      dirtyIds: Array.isArray(parsed.dirtyIds)
        ? parsed.dirtyIds.filter((id): id is string => typeof id === "string")
        : [],
      deletedIds: Array.isArray(parsed.deletedIds)
        ? parsed.deletedIds.filter((id): id is string => typeof id === "string")
        : [],
    };
  } catch {
    return { dirtyIds: [], deletedIds: [] };
  }
}

function writeJournalSyncState(state: JournalSyncState): void {
  try {
    if (state.dirtyIds.length === 0 && state.deletedIds.length === 0) {
      window.localStorage.removeItem(currentSyncKey());
    } else {
      window.localStorage.setItem(
        currentSyncKey(),
        JSON.stringify({
          dirtyIds: [...new Set(state.dirtyIds)].slice(-MAX_ENTRIES),
          deletedIds: [...new Set(state.deletedIds)].slice(-MAX_ENTRIES * 2),
        })
      );
    }
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function markJournalDirty(id: string): void {
  const state = readJournalSyncState();
  writeJournalSyncState({
    dirtyIds: [...state.dirtyIds.filter((x) => x !== id), id],
    deletedIds: state.deletedIds.filter((x) => x !== id),
  });
}

export function clearJournalDirty(id: string): void {
  const state = readJournalSyncState();
  writeJournalSyncState({
    dirtyIds: state.dirtyIds.filter((x) => x !== id),
    deletedIds: state.deletedIds,
  });
}

export function markJournalDeleted(id: string): void {
  const state = readJournalSyncState();
  writeJournalSyncState({
    dirtyIds: state.dirtyIds.filter((x) => x !== id),
    deletedIds: [...state.deletedIds.filter((x) => x !== id), id],
  });
}

export function clearJournalDeleted(id: string): void {
  const state = readJournalSyncState();
  writeJournalSyncState({
    dirtyIds: state.dirtyIds,
    deletedIds: state.deletedIds.filter((x) => x !== id),
  });
}

function entryTimestamp(entry: JournalEntry): number {
  const parsed = Date.parse(entry.updatedAt || entry.savedAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Pure merge helper preventing stale remote rows from overwriting newer local edits
 * or resurrecting entries whose remote delete previously failed.
 */
export function mergeRemoteAndLocalJournal(
  remoteEntries: JournalEntry[],
  localEntries: JournalEntry[],
  syncState: JournalSyncState
): {
  entries: JournalEntry[];
  pendingUpserts: JournalEntry[];
  pendingDeletes: string[];
} {
  const deletedSet = new Set(syncState.deletedIds);
  const dirtySet = new Set(syncState.dirtyIds);
  const remoteMap = new Map<string, JournalEntry>();
  const merged = new Map<string, JournalEntry>();
  const pendingUpserts: JournalEntry[] = [];

  for (const entry of remoteEntries) {
    if (deletedSet.has(entry.id)) continue;
    remoteMap.set(entry.id, entry);
    merged.set(entry.id, entry);
  }

  for (const local of localEntries) {
    if (deletedSet.has(local.id)) continue;
    const remote = remoteMap.get(local.id);
    if (!remote) {
      merged.set(local.id, local);
      pendingUpserts.push(local);
      continue;
    }
    if (dirtySet.has(local.id) || entryTimestamp(local) > entryTimestamp(remote)) {
      merged.set(local.id, local);
      pendingUpserts.push(local);
    }
  }

  const entries = [...merged.values()]
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, MAX_ENTRIES);
  const keptIds = new Set(entries.map((entry) => entry.id));

  return {
    entries,
    pendingUpserts: pendingUpserts.filter((entry) => keptIds.has(entry.id)),
    pendingDeletes: [...deletedSet],
  };
}

export function hasPendingJournalSync(): boolean {
  const state = readJournalSyncState();
  return state.dirtyIds.length > 0 || state.deletedIds.length > 0;
}

export function clearJournalDirtyIfCurrent(id: string, updatedAt: string | undefined): void {
  const current = readRaw().find((entry) => entry.id === id);
  if (current && updatedAt && current.updatedAt && current.updatedAt !== updatedAt) return;
  clearJournalDirty(id);
}

export function listJournal(): JournalEntry[] {
  return readRaw().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function replaceJournalCache(entries: JournalEntry[]): JournalEntry[] {
  const sorted = [...entries].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, MAX_ENTRIES);
  writeRaw(sorted);
  return sorted;
}

export function saveJournalEntry(
  input: Omit<JournalEntry, "id" | "savedAt" | "updatedAt">
): { entry: JournalEntry; entries: JournalEntry[] } {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const now = new Date().toISOString();
  const entry: JournalEntry = {
    ...input,
    id,
    savedAt: now,
    updatedAt: now,
  };
  const next = [entry, ...readRaw()].slice(0, MAX_ENTRIES);
  writeRaw(next);
  return { entry, entries: next };
}

export function updateJournalNote(id: string, recapNote: string): JournalEntry[] {
  const now = new Date().toISOString();
  const next = readRaw().map((entry) =>
    entry.id === id
      ? { ...entry, recapNote: recapNote.trim() || undefined, updatedAt: now }
      : entry
  );
  writeRaw(next);
  return next.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function deleteJournalEntry(id: string): JournalEntry[] {
  const next = readRaw().filter((entry) => entry.id !== id);
  writeRaw(next);
  return next.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function formatEntryMarkdown(entry: JournalEntry): string {
  const date = new Date(entry.savedAt).toLocaleString();
  const lines = [
    `# ${entry.bookTitle} — ${entry.bookAuthor}`,
    ``,
    `- **Saved:** ${date}`,
    `- **Mode:** ${entry.mode === "live" ? "Live AI" : "Demo"}`,
    `- **Turns:** ${entry.turnCount}`,
    `- **Core thesis:** ${entry.thesis}`,
  ];
  if (entry.recapNote) {
    lines.push(``, `## My takeaway`, ``, entry.recapNote);
  }
  const citationsByIndex = new Map(
    (entry.citations ?? []).map((item) => [item.messageIndex, item])
  );
  lines.push(``, `## Transcript`, ``);
  for (let i = 0; i < entry.messages.length; i += 1) {
    const message = entry.messages[i];
    const speaker = message.role === "user" ? "You" : "AI debate partner";
    lines.push(`**${speaker}:** ${message.content}`);
    const cite = citationsByIndex.get(i);
    if (cite) {
      const details: string[] = [];
      if (cite.status) details.push(`Status: ${cite.status}`);
      if (cite.verifiedPages?.length) details.push(`Verified pages: ${cite.verifiedPages.join(", ")}`);
      if (cite.verseLoci?.length) details.push(`References: ${cite.verseLoci.join(", ")}`);
      if (details.length > 0) lines.push(`_${details.join(" · ")}_`);
    }
    lines.push(``);
  }
  return lines.join("\n").trim();
}
