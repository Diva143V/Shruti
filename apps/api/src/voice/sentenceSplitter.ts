import type { SpokenSegment } from "@book-tale/shared";

export const ABBREVIATIONS = new Set([
  "p", "pp", "ch", "vol", "dr", "mr", "mrs", "ms", "st", "vs", "eg", "ie", "jr", "sr",
]);

function isAbbreviationOrInitial(segment: string): boolean {
  const prevWord = segment.match(/(?:^|\s)([A-Za-z]+)\.$/)?.[1] ?? "";
  return prevWord.length === 1 || ABBREVIATIONS.has(prevWord.toLowerCase());
}

/**
 * Splits a block of text into sentence-level spoken segments while preserving
 * common abbreviations and Indic danda sentence endings.
 */
export function splitSpokenSegments(
  text: string,
  evidenceIds?: string[]
): SpokenSegment[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const rawParts = cleaned.split(
    /(?:(?<=[.!?])\s+(?=[A-Z0-9"“'‘\u0900-\u0D7F])|(?<=[।॥][”’"']?)\s*(?=[\p{L}\p{N}“‘]))/u
  );
  const sentences: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const prev = sentences.at(-1);
    if (prev && isAbbreviationOrInitial(prev)) {
      sentences[sentences.length - 1] = `${prev} ${trimmed}`;
      continue;
    }
    sentences.push(trimmed);
  }

  const uniqueEvidenceIds =
    evidenceIds && evidenceIds.length > 0 ? [...new Set(evidenceIds)] : undefined;

  return sentences.map((sentence, index) => ({
    segmentId: `seg-${index + 1}`,
    text: sentence,
    ...(uniqueEvidenceIds ? { evidenceIds: uniqueEvidenceIds } : {}),
  }));
}

/**
 * Extracts the first complete sentence from a streaming LLM text buffer,
 * returning null until a sentence boundary (outside abbreviations) is reached.
 */
export function extractCompleteSentence(buffer: string): { sentence: string; rest: string } | null {
  const boundaries = /(?:[.!?]\s+(?=[A-Z0-9"“'‘\u0900-\u0D7F])|[।॥][”’"']?\s*(?=[\p{L}\p{N}“‘]))/gu;
  for (const match of buffer.matchAll(boundaries)) {
    const end = match.index + match[0].length;
    const candidate = buffer.slice(0, end).trim();
    if (isAbbreviationOrInitial(candidate)) continue;
    return { sentence: candidate, rest: buffer.slice(end) };
  }
  return null;
}

/**
 * Chunks text to stay within Sarvam Bulbul v4-pro per-request character limits
 * while keeping sentences intact whenever possible.
 */
export function chunkTextForPro(text: string, maxChars = 480): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const rawParts = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘<\[])/);
  const sentences: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const prev = sentences.at(-1);
    if (prev && isAbbreviationOrInitial(prev)) {
      sentences[sentences.length - 1] = `${prev} ${trimmed}`;
      continue;
    }
    sentences.push(trimmed);
  }

  const pushLongSentence = (sentence: string, target: string[]) => {
    let remaining = sentence.trim();
    while (remaining.length > maxChars) {
      const window = remaining.slice(0, maxChars + 1);
      const lastSpace = window.lastIndexOf(" ");
      const splitAt = lastSpace > Math.floor(maxChars * 0.4) ? lastSpace : maxChars;
      const piece = remaining.slice(0, splitAt).trim();
      if (piece) target.push(piece);
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) target.push(remaining);
  };

  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushLongSentence(sentence, chunks);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
