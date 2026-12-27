import type { JournalEntry } from "@book-tale/shared";
import JSZip from "jszip";
import type { FlashcardRecord } from "./service.js";

function safeFilename(raw: string): string {
  return (
    raw
      .normalize("NFKC")
      .replace(/[<>:"/\\|?*\p{Cc}]+/gu, "-")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Untitled"
  );
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

export async function buildObsidianExportZip(input: {
  journalEntries: readonly JournalEntry[];
  flashcards: readonly FlashcardRecord[];
  exportedAt?: string;
}): Promise<Uint8Array> {
  const zip = new JSZip();
  const exportedAt = input.exportedAt ?? new Date().toISOString();
  const vault = zip.folder("Shruti-Vault")!;

  const indexLines = [
    "---",
    `title: ${yamlString("Shruti Reading Vault")}`,
    `exportedAt: ${yamlString(exportedAt)}`,
    `journalCount: ${input.journalEntries.length}`,
    `flashcardCount: ${input.flashcards.length}`,
    "---",
    "",
    "# Shruti Reading Vault",
    "",
    "## Debate Journal",
  ];

  const journalFolder = vault.folder("Journal")!;
  for (const entry of input.journalEntries) {
    const fileStem = `${safeFilename(entry.bookTitle)} - ${entry.id.slice(0, 8)}`;
    indexLines.push(`- [[Journal/${fileStem}|${entry.bookTitle}]] (${entry.bookAuthor})`);

    const mdLines = [
      "---",
      `id: ${yamlString(entry.id)}`,
      `bookId: ${yamlString(entry.bookId)}`,
      `title: ${yamlString(entry.bookTitle)}`,
      `author: ${yamlString(entry.bookAuthor)}`,
      `genre: ${yamlString(entry.bookGenre)}`,
      `savedAt: ${yamlString(entry.savedAt)}`,
      `turns: ${entry.turnCount}`,
      `mode: ${yamlString(entry.mode)}`,
      "tags:",
      "  - shruti",
      "  - socratic-debate",
      "---",
      "",
      `# ${entry.bookTitle}`,
      `*${entry.bookAuthor}* · ${entry.bookGenre}`,
      "",
      "## Thesis",
      entry.thesis,
      "",
    ];

    if (entry.recapNote) {
      mdLines.push("## Takeaway Note", entry.recapNote, "");
    }

    mdLines.push("## Dialogue");
    for (const msg of entry.messages) {
      const speaker = msg.role === "user" ? "Reader" : "Shruti";
      mdLines.push(`**${speaker}:** ${msg.content}`, "");
    }

    journalFolder.file(`${fileStem}.md`, mdLines.join("\n"));
  }

  if (input.journalEntries.length === 0) {
    indexLines.push("- *No saved journal entries yet.*");
  }

  indexLines.push("", "## Flashcards");
  const cardsFolder = vault.folder("Flashcards")!;
  if (input.flashcards.length > 0) {
    const grouped = new Map<string, FlashcardRecord[]>();
    for (const card of input.flashcards) {
      const list = grouped.get(card.bookId) ?? [];
      list.push(card);
      grouped.set(card.bookId, list);
    }
    for (const [bookId, cards] of grouped) {
      const stem = safeFilename(bookId);
      indexLines.push(`- [[Flashcards/${stem}|${bookId}]] (${cards.length} cards)`);
      const lines = [
        "---",
        `bookId: ${yamlString(bookId)}`,
        `cardCount: ${cards.length}`,
        "tags:",
        "  - shruti",
        "  - flashcards",
        "---",
        "",
        `# Flashcards — ${bookId}`,
        "",
      ];
      for (const card of cards) {
        lines.push(`### Q: ${card.front}`, "", `> ${card.back}`, "");
        lines.push(
          `- Due: \`${card.dueAt}\` · Stability: \`${card.stability.toFixed(2)}\` · Reps: \`${card.reps}\``,
          ""
        );
      }
      cardsFolder.file(`${stem}.md`, lines.join("\n"));
    }
  } else {
    indexLines.push("- *No flashcards created yet.*");
  }

  vault.file("INDEX.md", indexLines.join("\n"));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
