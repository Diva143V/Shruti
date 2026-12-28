export function chunkText(text: string, maxChars: number): string[] {
  if (!Number.isSafeInteger(maxChars) || maxChars < 2) {
    throw new RangeError("maxChars must be an integer of at least 2.");
  }
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const blocks = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  const pushPiece = (piece: string) => {
    const clean = piece.trim();
    if (!clean) return;
    if (clean.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      const sentences = clean.split(/(?<=[.!?।॥])\s+/);
      let sentenceBuf = "";
      for (const sentence of sentences) {
        if (!sentence) continue;
        if (sentence.length > maxChars) {
          if (sentenceBuf) {
            chunks.push(sentenceBuf);
            sentenceBuf = "";
          }
          for (const word of sentence.match(/\S+/gu) ?? []) {
            const next = sentenceBuf ? `${sentenceBuf} ${word}` : word;
            if (next.length <= maxChars) {
              sentenceBuf = next;
              continue;
            }
            if (sentenceBuf) chunks.push(sentenceBuf);
            sentenceBuf = "";
            if (word.length <= maxChars) {
              sentenceBuf = word;
              continue;
            }
            for (const character of word) {
              if (sentenceBuf.length + character.length > maxChars) {
                chunks.push(sentenceBuf);
                sentenceBuf = "";
              }
              sentenceBuf += character;
            }
          }
          if (sentenceBuf) chunks.push(sentenceBuf);
          sentenceBuf = "";
          continue;
        }
        const next = sentenceBuf ? `${sentenceBuf} ${sentence}` : sentence;
        if (next.length > maxChars) {
          chunks.push(sentenceBuf);
          sentenceBuf = sentence;
        } else {
          sentenceBuf = next;
        }
      }
      if (sentenceBuf) chunks.push(sentenceBuf);
      return;
    }

    const candidate = current ? `${current}\n\n${clean}` : clean;
    if (candidate.length > maxChars) {
      chunks.push(current);
      current = clean;
    } else {
      current = candidate;
    }
  };

  for (const block of blocks) pushPiece(block);
  if (current) chunks.push(current);
  return chunks;
}

const SPEECH_LIGATURES: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};
const SPEECH_LIGATURE_RE = /[\uFB00-\uFB06]/g;
// Strip BOM, soft hyphen, and ASCII control chars while preserving Indic ZWJ/ZWNJ (\u200C/\u200D).
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control character sanitization
const SPEECH_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\uFEFF]/g;
const SPEECH_DEHYPHEN_PREV_RE = /([A-Za-z]{2,})[-‐‑]$/;
const SPEECH_DEHYPHEN_NEXT_RE = /^([a-z]{2,})/;
const SPEECH_PAGE_ONLY_RE = /^(?:[-–—]\s*)?\d{1,4}(?:\s*[-–—])?$|^page\s+\d+(?:\s+(?:of|\/)\s+\d+)?$/i;

/** Smooths extracted PDF text for natural TTS narration while keeping paragraph breaks. */
export function cleanTextForSpeech(text: string): string {
  const normalized = text
    .replace(SPEECH_CONTROL_RE, "")
    .replace(SPEECH_LIGATURE_RE, (ch) => SPEECH_LIGATURES[ch] ?? ch)
    .replace(/\u00A0/g, " ")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!normalized) return "";

  return normalized
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
      if (lines.length === 0) return "";
      let joined = lines[0];
      for (let i = 1; i < lines.length; i += 1) {
        if (SPEECH_DEHYPHEN_PREV_RE.test(joined) && SPEECH_DEHYPHEN_NEXT_RE.test(lines[i])) {
          joined = joined.replace(/[-‐‑]$/, "") + lines[i];
        } else {
          joined = `${joined} ${lines[i]}`;
        }
      }
      return joined
        .replace(/\s*\[\d+(?:\s*[,–-]\s*\d+)*\]/g, "")
        .replace(/\bpage\s+\d+(?:\s+(?:of|\/)\s+\d+)?\b/gi, "")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
    })
    .filter((block) => block.length > 0 && !SPEECH_PAGE_ONLY_RE.test(block))
    .join("\n\n");
}
