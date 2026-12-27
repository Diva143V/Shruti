import type { JournalEntry } from "@book-tale/shared";

const LEGACY_STORAGE_KEY = "book-tale.journal.v1";
const STORAGE_KEY_PREFIX = "book-tale.journal.v2.";
const MAX_ENTRIES = 50;

let activeJournalUserId: string | null = null;

export function setJournalStorageUser(userId: string | null): void {
  activeJournalUserId = userId;
}

function currentStorageKey(): string {
  return activeJournalUserId ? `${STORAGE_KEY_PREFIX}${activeJournalUserId}` : LEGACY_STORAGE_KEY;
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

export function listJournal(): JournalEntry[] {
  return readRaw().sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function replaceJournalCache(entries: JournalEntry[]): JournalEntry[] {
  const sorted = [...entries].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, MAX_ENTRIES);
  writeRaw(sorted);
  return sorted;
}

export function saveJournalEntry(
  input: Omit<JournalEntry, "id" | "savedAt">
): { entry: JournalEntry; entries: JournalEntry[] } {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const entry: JournalEntry = {
    ...input,
    id,
    savedAt: new Date().toISOString(),
  };
  const next = [entry, ...readRaw()].slice(0, MAX_ENTRIES);
  writeRaw(next);
  return { entry, entries: next };
}

export function updateJournalNote(id: string, recapNote: string): JournalEntry[] {
  const next = readRaw().map((entry) =>
    entry.id === id ? { ...entry, recapNote: recapNote.trim() || undefined } : entry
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
  lines.push(``, `## Transcript`, ``);
  for (const message of entry.messages) {
    const speaker = message.role === "user" ? "You" : "AI debate partner";
    lines.push(`**${speaker}:** ${message.content}`, ``);
  }
  return lines.join("\n").trim();
}
