import type { DocumentChunk, ParsedDocumentPage } from "./types.js";

export interface ChunkingOptions {
  targetChars?: number;
  overlapChars?: number;
  maxChunks?: number;
}

export function estimateTokens(text: string): number {
  const normalized = text.trim();
  if (!normalized) return 0;
  return Math.max(1, Math.ceil(normalized.length / 4));
}

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function splitLongParagraph(paragraph: string, targetChars: number): string[] {
  if (paragraph.length <= targetChars) return [paragraph];
  const sentences = paragraph.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [paragraph];
  const out: string[] = [];
  let current = "";
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length > targetChars) {
      if (current) {
        out.push(current);
        current = "";
      }
      for (let i = 0; i < sentence.length; i += targetChars) {
        out.push(sentence.slice(i, i + targetChars).trim());
      }
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > targetChars && current) {
      out.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) out.push(current);
  return out;
}

export function chunkDocumentPages(
  bookId: string,
  pages: readonly ParsedDocumentPage[],
  options: ChunkingOptions = {}
): DocumentChunk[] {
  const targetChars = Math.max(200, Math.min(4_000, options.targetChars ?? 1_200));
  const overlapChars = Math.max(
    0,
    Math.min(Math.floor(targetChars / 2), options.overlapChars ?? 160)
  );
  const maxChunks = Math.max(1, options.maxChunks ?? 500);

  const chunks: DocumentChunk[] = [];
  let globalOffset = 0;

  for (const page of pages) {
    if (chunks.length >= maxChunks) break;
    const units = splitParagraphs(page.text).flatMap((para) =>
      splitLongParagraph(para, targetChars)
    );
    if (units.length === 0) continue;

    let buffer = "";
    let chunkStartOffset = globalOffset;

    const flush = (text: string) => {
      const cleaned = text.trim();
      if (!cleaned || chunks.length >= maxChunks) return;
      const idx = chunks.length;
      chunks.push({
        id: `${bookId}:chunk:${idx}`,
        bookId,
        page: page.page,
        sectionTitle: page.title,
        text: cleaned,
        tokenEstimate: estimateTokens(cleaned),
        charOffset: chunkStartOffset,
      });
    };

    for (const unit of units) {
      const candidate = buffer ? `${buffer}\n\n${unit}` : unit;
      if (candidate.length > targetChars && buffer) {
        flush(buffer);
        const tail = overlapChars > 0 ? buffer.slice(-overlapChars).trim() : "";
        const alignedTail = tail ? tail.replace(/^\S*\s+/, "") : "";
        chunkStartOffset = globalOffset;
        buffer = alignedTail ? `${alignedTail}\n\n${unit}` : unit;
      } else {
        buffer = candidate;
      }
      globalOffset += unit.length + 1;
    }

    if (buffer) {
      flush(buffer);
    }
  }

  return chunks;
}
