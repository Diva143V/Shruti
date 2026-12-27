import { randomUUID } from "node:crypto";
import { GroupMemoryError, MAX_MEMORY_CHARS, type MemoryAdapter } from "../errors.js";

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "what", "which", "who", "when", "where",
  "why", "how", "about", "into", "their", "there", "they", "them", "these",
  "those", "your", "you", "our", "should", "would", "could", "does", "did",
  "can", "will", "just", "more", "some", "any", "than", "then", "also", "been",
  "book", "author", "page", "pdf", "think", "really", "make", "mean", "says",
  "agree", "disagree", "only", "very", "like", "here", "over", "most", "even",
]);

export function truncateText(text: string, max = MAX_MEMORY_CHARS): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(matches.filter((token) => !STOPWORDS.has(token)))];
}

function countTermHits(text: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  let score = 0;
  const lower = text.toLowerCase();
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu");
    const matches = lower.match(re);
    if (matches) score += matches.length;
  }
  return score;
}

interface StoredMemoryRecord {
  id: string;
  content: string;
  metadata?: Record<string, string>;
  createdAt: number;
}

export function createInMemoryAdapter(): MemoryAdapter {
  const banks = new Map<string, StoredMemoryRecord[]>();

  return {
    mode: "demo",
    async retain(bankId, content, metadata) {
      const cleaned = content.replace(/\s+/g, " ").trim();
      if (!cleaned) return;
      if (!banks.has(bankId) && banks.size >= 500) {
        throw new GroupMemoryError("Memory bank capacity reached.", 429);
      }
      const list = banks.get(bankId) ?? [];
      if (list.length >= 100) {
        throw new GroupMemoryError("Memory bank capacity reached.", 429);
      }
      list.push({
        id: metadata?.saveId ?? randomUUID(),
        content: cleaned,
        metadata,
        createdAt: Date.now(),
      });
      banks.set(bankId, list);
    },
    async recall(bankId, query, limit) {
      const list = banks.get(bankId);
      if (!list || list.length === 0 || limit <= 0) return [];
      const terms = tokenize(query);
      const ranked = list
        .map((record, index) => ({
          record,
          index,
          score: countTermHits(record.content, terms),
        }))
        .sort((a, b) => b.score - a.score || b.index - a.index);
      return ranked
        .filter((item) => item.score > 0)
        .slice(0, limit)
        .map(({ record }) => ({ id: record.id, text: record.content, metadata: record.metadata }));
    },
    async recent(bankId, limit) {
      return (banks.get(bankId) ?? [])
        .slice(-limit)
        .reverse()
        .map((record) => ({ id: record.id, text: record.content, metadata: record.metadata }));
    },
    async reflect(bankId) {
      const list = banks.get(bankId);
      if (!list || list.length === 0) return "";

      const termCounts = new Map<string, number>();
      const bookTitles = new Set<string>();
      for (const record of list) {
        const title = record.metadata?.bookTitle;
        if (title) bookTitles.add(title);
        for (const term of tokenize(record.content)) {
          termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
        }
      }
      const topThemes = [...termCounts.entries()]
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 4)
        .map(([term]) => term);

      const latest = truncateText(list[list.length - 1].content, 160);
      const scope =
        bookTitles.size > 0
          ? `across ${[...bookTitles].slice(0, 4).join(", ")}`
          : `across ${list.length} saved ${list.length === 1 ? "note" : "notes"}`;
      const themeNote =
        topThemes.length > 0
          ? `Recurring themes include ${topThemes.join(", ")}.`
          : "Add more saved debates to reveal stronger cross-book patterns.";
      return `In demo memory ${scope}. ${themeNote} Latest stance: "${latest}"`;
    },
    async clear(bankId) {
      banks.delete(bankId);
    },
    async count(bankId) {
      return banks.get(bankId)?.length ?? 0;
    },
  };
}
