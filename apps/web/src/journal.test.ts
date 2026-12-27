import assert from "node:assert/strict";
import test from "node:test";
import type { JournalEntry } from "@book-tale/shared";
import { formatEntryMarkdown, mergeRemoteAndLocalJournal } from "./journal.js";

function makeEntry(overrides: Partial<JournalEntry> = {}): JournalEntry {
  return {
    id: overrides.id ?? "entry-1",
    bookId: "on-liberty",
    bookTitle: "On Liberty",
    bookAuthor: "John Stuart Mill",
    bookGenre: "Philosophy",
    thesis: "Free speech guards truth against dogma.",
    savedAt: "2026-12-27T10:00:00.000Z",
    updatedAt: "2026-12-27T10:00:00.000Z",
    mode: "demo",
    turnCount: 1,
    messages: [
      { role: "user", content: "Algorithms amplify outrage." },
      { role: "assistant", content: "Mill still distrusts gatekeepers. Who decides?" },
    ],
    ...overrides,
  };
}

test("mergeRemoteAndLocalJournal preserves dirty local edits and never resurrects deleted entries", () => {
  const remoteNewerIgnoredWhenDirty = makeEntry({
    id: "edited",
    recapNote: "Stale remote note",
    updatedAt: "2026-12-27T11:00:00.000Z",
  });
  const localDirty = makeEntry({
    id: "edited",
    recapNote: "Offline edited note",
    updatedAt: "2026-12-27T10:30:00.000Z",
  });
  const remoteDeleted = makeEntry({ id: "deleted-locally" });
  const localOnly = makeEntry({ id: "local-new", savedAt: "2026-12-27T12:00:00.000Z" });
  const remoteNewer = makeEntry({
    id: "remote-wins",
    recapNote: "Fresh remote note",
    updatedAt: "2026-12-27T12:00:00.000Z",
  });
  const localOlder = makeEntry({
    id: "remote-wins",
    recapNote: "Old local note",
    updatedAt: "2026-12-27T09:00:00.000Z",
  });

  const merged = mergeRemoteAndLocalJournal(
    [remoteNewerIgnoredWhenDirty, remoteDeleted, remoteNewer],
    [localDirty, localOnly, localOlder],
    { dirtyIds: ["edited"], deletedIds: ["deleted-locally"] }
  );

  assert.deepEqual(
    merged.entries.map((e) => e.id).sort(),
    ["edited", "local-new", "remote-wins"]
  );
  assert.equal(merged.entries.find((e) => e.id === "edited")?.recapNote, "Offline edited note");
  assert.equal(merged.entries.find((e) => e.id === "remote-wins")?.recapNote, "Fresh remote note");
  assert.deepEqual(merged.pendingUpserts.map((e) => e.id).sort(), ["edited", "local-new"]);
  assert.deepEqual(merged.pendingDeletes, ["deleted-locally"]);
});

test("mergeRemoteAndLocalJournal does not upsert entries dropped by the local cap", () => {
  const remote = Array.from({ length: 50 }, (_, index) =>
    makeEntry({
      id: `remote-${index}`,
      savedAt: `2026-12-27T12:${String(index).padStart(2, "0")}:00.000Z`,
      updatedAt: `2026-12-27T12:${String(index).padStart(2, "0")}:00.000Z`,
    })
  );
  const droppedLocal = makeEntry({
    id: "too-old-local",
    savedAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
  });

  const merged = mergeRemoteAndLocalJournal(remote, [droppedLocal], {
    dirtyIds: [],
    deletedIds: [],
  });

  assert.equal(merged.entries.length, 50);
  assert.equal(merged.entries.some((entry) => entry.id === "too-old-local"), false);
  assert.deepEqual(merged.pendingUpserts.map((entry) => entry.id), []);
});

test("formatEntryMarkdown includes compact citation provenance when present", () => {
  const entry = makeEntry({
    citations: [
      {
        messageIndex: 1,
        status: "grounded",
        verifiedPages: [12, 14],
        verseLoci: ["BG 2.47"],
      },
    ],
  });
  const md = formatEntryMarkdown(entry);
  assert.match(md, /Verified pages: 12, 14/);
  assert.match(md, /References: BG 2\.47/);
  assert.match(md, /Status: grounded/);
});

test("formatEntryMarkdown includes citation status even without pages or loci", () => {
  const entry = makeEntry({
    citations: [{ messageIndex: 1, status: "insufficient_evidence" }],
  });
  const md = formatEntryMarkdown(entry);
  assert.match(md, /Status: insufficient_evidence/);
});
