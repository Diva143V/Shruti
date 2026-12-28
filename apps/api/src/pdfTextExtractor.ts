import type { SourcePassage } from "@book-tale/shared";
export { cleanTextForSpeech } from "@book-tale/shared";

export interface PositionedRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  hasEOL?: boolean;
}

export interface TextLine {
  x: number;
  y: number;
  endX: number;
  width: number;
  fontSize: number;
  text: string;
}

export interface PdfOutlineEntry {
  title: string;
  page: number;
}

export interface ExtractedPdfResult {
  pages: SourcePassage[];
  totalPages: number;
  info: {
    title?: string;
    author?: string;
  };
  outline: PdfOutlineEntry[];
}

const LATIN_LIGATURES: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};
const LATIN_LIGATURE_RE = /[\uFB00-\uFB06]/g;
// Strip BOM, soft hyphen, and ASCII control chars while preserving Indic ZWJ/ZWNJ (\u200C/\u200D).
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control character sanitization
const STRAY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\uFEFF]/g;
const NO_SPACE_BEFORE_RE = /^[,.;:!?%)\]}»”’]/;
const NO_SPACE_AFTER_RE = /[(\[{«“‘—–]$/;
const DEHYPHENATE_PREV_RE = /([A-Za-z]{2,})[-‐‑]$/;
const DEHYPHENATE_NEXT_RE = /^([a-z]{2,})/;
const SENTENCE_END_RE = /[.!?]["”’')\]\u0964\u0965]*$/;
const STANDALONE_PAGE_NUM_RE = /^(?:[-–—]\s*)?\d{1,4}(?:\s*[-–—])?$/;
const PAGE_OF_RE = /^page\s+\d+(?:\s+(?:of|\/)\s+\d+)?$/i;
const HEADING_OR_LIST_RE =
  /^(?:chapter\s+[\divxlc]+|part\s+[\divxlc]+|section\s+\d+|prologue|epilogue|\d+[.)]\s+|[•·▪◦\-*]\s+|\[\d+\]\s+)/i;

function normalizeChars(text: string): string {
  return text
    .replace(STRAY_CONTROL_RE, "")
    .replace(LATIN_LIGATURE_RE, (ch) => LATIN_LIGATURES[ch] ?? ch)
    .replace(/\u00A0/g, " ");
}

function median(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function joinRunsOnLine(runs: PositionedRun[]): TextLine | null {
  const ordered = [...runs].sort((a, b) => a.x - b.x);
  let text = "";
  let prevEndX = ordered[0].x;
  let prevFont = ordered[0].fontSize;
  let minX = ordered[0].x;
  let maxEndX = ordered[0].x + Math.max(0, ordered[0].width);
  let fontSum = 0;
  let fontCount = 0;
  let ySum = 0;
  let yWeight = 0;

  for (const run of ordered) {
    const clean = normalizeChars(run.str);
    if (!clean) continue;
    const isWhitespaceOnly = /^\s+$/.test(clean);
    const trimmed = clean.replace(/[ \t]+/g, " ");

    if (!text) {
      if (isWhitespaceOnly) continue;
      text = trimmed.trimStart();
      minX = run.x;
      prevEndX = run.x + Math.max(0, run.width);
      maxEndX = prevEndX;
      prevFont = run.fontSize;
    } else if (isWhitespaceOnly) {
      if (!text.endsWith(" ")) text += " ";
      prevEndX = Math.max(prevEndX, run.x + Math.max(0, run.width));
      maxEndX = Math.max(maxEndX, prevEndX);
    } else {
      const gap = run.x - prevEndX;
      const font = Math.max(6, Math.min(prevFont, run.fontSize));
      const piece = trimmed.trimStart();
      const needsSpace =
        !text.endsWith(" ") &&
        !clean.startsWith(" ") &&
        gap > font * 0.18 &&
        !NO_SPACE_BEFORE_RE.test(piece) &&
        !NO_SPACE_AFTER_RE.test(text);
      if (needsSpace) text += " ";
      text += piece;
      prevEndX = run.x + Math.max(0, run.width);
      maxEndX = Math.max(maxEndX, prevEndX);
      prevFont = run.fontSize;
    }

    const weight = Math.max(1, run.str.trim().length);
    fontSum += run.fontSize * weight;
    fontCount += weight;
    ySum += run.y * weight;
    yWeight += weight;
  }

  const finalText = text.replace(/[ \t]+/g, " ").trim();
  if (!finalText) return null;

  return {
    x: minX,
    y: yWeight > 0 ? ySum / yWeight : ordered[0].y,
    endX: maxEndX,
    width: Math.max(0, maxEndX - minX),
    fontSize: fontCount > 0 ? fontSum / fontCount : ordered[0].fontSize,
    text: finalText,
  };
}

/** Group positioned text runs into visual lines sharing a baseline. */
export function groupRunsIntoLines(runs: PositionedRun[]): TextLine[] {
  const active = runs.filter((run) => normalizeChars(run.str).trim().length > 0);
  if (active.length === 0) return [];

  // Sort top-to-bottom (higher PDF Y first), then left-to-right.
  active.sort((a, b) => b.y - a.y || a.x - b.x);

  const buckets: { y: number; fontSize: number; runs: PositionedRun[] }[] = [];
  for (const run of active) {
    const prev = buckets[buckets.length - 1];
    if (prev) {
      const tolerance = Math.max(2.5, Math.min(prev.fontSize, run.fontSize) * 0.42);
      if (Math.abs(prev.y - run.y) <= tolerance) {
        prev.runs.push(run);
        prev.y = (prev.y * (prev.runs.length - 1) + run.y) / prev.runs.length;
        continue;
      }
    }
    buckets.push({ y: run.y, fontSize: run.fontSize, runs: [run] });
  }

  const lines: TextLine[] = [];
  for (const bucket of buckets) {
    const line = joinRunsOnLine(bucket.runs);
    if (line) lines.push(line);
  }
  return lines.sort((a, b) => b.y - a.y || a.x - b.x);
}

/**
 * Splits a page into left/right columns when a clear vertical gutter exists
 * near the horizontal center. Falls back to single-column when uncertain.
 */
function findTwoColumnSplitX(runs: PositionedRun[], pageWidth: number): number | null {
  const active = runs.filter((r) => normalizeChars(r.str).trim().length > 0 && r.width > 0);
  if (active.length < 6 || pageWidth <= 0) return null;

  const minX = Math.min(...active.map((r) => r.x));
  const maxX = Math.max(...active.map((r) => r.x + r.width));
  const span = maxX - minX;
  if (span < pageWidth * 0.45) return null;

  const binCount = 48;
  const bins = new Array<number>(binCount).fill(0);
  const binWidth = span / binCount;

  for (const run of active) {
    // Ignore very wide lines (titles, abstracts, spanning banners) when probing the gutter.
    if (run.width > span * 0.56) continue;
    const startBin = Math.max(0, Math.min(binCount - 1, Math.floor((run.x - minX) / binWidth)));
    const endBin = Math.max(
      startBin,
      Math.min(binCount - 1, Math.floor((run.x + run.width - minX) / binWidth)),
    );
    for (let b = startBin; b <= endBin; b += 1) {
      bins[b] += 1;
    }
  }

  // Search the central band [36% .. 64%] for the widest near-empty valley.
  const searchStart = Math.floor(binCount * 0.36);
  const searchEnd = Math.ceil(binCount * 0.64);
  let bestStart = -1;
  let bestLen = 0;
  let runStart = -1;

  for (let b = searchStart; b <= searchEnd; b += 1) {
    if (b < binCount && bins[b] === 0) {
      if (runStart === -1) runStart = b;
    } else if (runStart !== -1) {
      const len = b - runStart;
      if (len > bestLen) {
        bestLen = len;
        bestStart = runStart;
      }
      runStart = -1;
    }
  }

  if (bestLen < 1 || bestStart === -1) return null;
  const splitX = minX + (bestStart + bestLen / 2) * binWidth;

  const bodyRuns = active.filter((r) => r.width <= span * 0.56);
  const leftRuns = bodyRuns.filter((r) => r.x + r.width <= splitX + binWidth * 0.25);
  const rightRuns = bodyRuns.filter((r) => r.x >= splitX - binWidth * 0.25);
  if (leftRuns.length < 4 || rightRuns.length < 4) return null;
  const minRatio = Math.min(leftRuns.length, rightRuns.length) / Math.max(1, bodyRuns.length);
  if (minRatio < 0.18) return null;

  const leftLines = groupRunsIntoLines(leftRuns);
  const rightLines = groupRunsIntoLines(rightRuns);
  if (leftLines.length < 3 || rightLines.length < 3) return null;

  // Confirm vertical overlap between the two columns (not just left-aligned header + right-aligned note).
  const overlapTop = Math.min(leftLines[0].y, rightLines[0].y);
  const overlapBottom = Math.max(
    leftLines[leftLines.length - 1].y,
    rightLines[rightLines.length - 1].y,
  );
  if (overlapTop <= overlapBottom) return null;

  const leftInOverlap = leftLines.filter((l) => l.y <= overlapTop + 4 && l.y >= overlapBottom - 4).length;
  const rightInOverlap = rightLines.filter((l) => l.y <= overlapTop + 4 && l.y >= overlapBottom - 4).length;
  if (leftInOverlap < 2 || rightInOverlap < 2) return null;

  return splitX;
}

function joinTwoLines(prevText: string, nextText: string): string {
  if (DEHYPHENATE_PREV_RE.test(prevText) && DEHYPHENATE_NEXT_RE.test(nextText)) {
    return prevText.replace(/[-‐‑]$/, "") + nextText;
  }
  return `${prevText} ${nextText}`;
}

/** Convert ordered lines of a single column into cleaned paragraphs. */
export function linesToParagraphs(lines: TextLine[]): string[] {
  if (lines.length === 0) return [];
  const ordered = [...lines].sort((a, b) => b.y - a.y || a.x - b.x);
  const fontSizes = ordered.map((l) => l.fontSize);
  const medFont = median(fontSizes, 12);

  const gaps: number[] = [];
  for (let i = 1; i < ordered.length; i += 1) {
    const gap = ordered[i - 1].y - ordered[i].y;
    if (gap > 2 && gap < medFont * 3.5) gaps.push(gap);
  }
  const medGap = median(gaps, medFont * 1.25);

  const xs = ordered.map((l) => l.x);
  const sortedXs = [...xs].sort((a, b) => a - b);
  const baseLeft = sortedXs[Math.floor(sortedXs.length * 0.15)] ?? sortedXs[0];
  const maxWidth = Math.max(...ordered.map((l) => l.width), 1);

  const paragraphs: string[] = [];
  let current = ordered[0].text;
  let prev = ordered[0];

  for (let i = 1; i < ordered.length; i += 1) {
    const next = ordered[i];
    const gap = prev.y - next.y;
    const largeGap = gap > Math.max(medGap * 1.38, Math.max(prev.fontSize, next.fontSize) * 1.55);
    const fontShift = Math.abs(next.fontSize - prev.fontSize) > Math.min(prev.fontSize, next.fontSize) * 0.18;
    const indented =
      next.x - baseLeft > Math.max(8, medFont * 0.9) &&
      (SENTENCE_END_RE.test(prev.text) || prev.width < maxWidth * 0.85);
    const shortEndedLine = prev.width < maxWidth * 0.68 && SENTENCE_END_RE.test(prev.text);
    const newHeadingOrList = HEADING_OR_LIST_RE.test(next.text);

    if (largeGap || fontShift || indented || shortEndedLine || newHeadingOrList) {
      paragraphs.push(current.trim());
      current = next.text;
    } else {
      current = joinTwoLines(current, next.text);
    }
    prev = next;
  }

  if (current.trim()) paragraphs.push(current.trim());
  return paragraphs.filter(Boolean);
}

/** Extract reading-order paragraphs from positioned PDF text runs on one page. */
export function extractTextFromRuns(runs: PositionedRun[], pageWidth: number): string {
  const active = runs.filter((r) => normalizeChars(r.str).trim().length > 0);
  if (active.length === 0) return "";

  const splitX = findTwoColumnSplitX(active, pageWidth);
  if (splitX === null) {
    return linesToParagraphs(groupRunsIntoLines(active)).join("\n\n");
  }

  // Classify runs into full-width spanning lines vs left column vs right column.
  const minX = Math.min(...active.map((r) => r.x));
  const maxX = Math.max(...active.map((r) => r.x + r.width));
  const span = maxX - minX;
  const roughLines = groupRunsIntoLines(active);
  const spanningYs: number[] = [];

  // Re-split lines using exact run bounds so a left line + right line on the same Y aren't merged!
  const leftRuns: PositionedRun[] = [];
  const rightRuns: PositionedRun[] = [];
  const spanningRuns: PositionedRun[] = [];

  for (const run of active) {
    const endX = run.x + Math.max(0, run.width);
    const crossesSplit = run.x < splitX - 4 && endX > splitX + 4;
    if (crossesSplit || run.width > span * 0.56) {
      spanningRuns.push(run);
    } else if ((run.x + endX) / 2 < splitX) {
      leftRuns.push(run);
    } else {
      rightRuns.push(run);
    }
  }

  const spanningLines = groupRunsIntoLines(spanningRuns);
  for (const line of spanningLines) spanningYs.push(line.y);
  spanningYs.sort((a, b) => b - a);

  const leftLines = groupRunsIntoLines(leftRuns);
  const rightLines = groupRunsIntoLines(rightRuns);

  // If no spanning lines split the page, emit left column then right column.
  if (spanningLines.length === 0 || roughLines.length === 0) {
    return [
      ...linesToParagraphs(leftLines),
      ...linesToParagraphs(rightLines),
    ].join("\n\n");
  }

  // Segment the page into bands separated by spanning lines (e.g. title/abstract above 2 cols).
  const orderedSpans = [...spanningLines].sort((a, b) => b.y - a.y);
  const outParagraphs: string[] = [];
  let upperBound = Number.POSITIVE_INFINITY;

  const flushBand = (topY: number, bottomY: number) => {
    const bandLeft = leftLines.filter((l) => l.y < topY && l.y > bottomY);
    const bandRight = rightLines.filter((l) => l.y < topY && l.y > bottomY);
    if (bandLeft.length > 0) outParagraphs.push(...linesToParagraphs(bandLeft));
    if (bandRight.length > 0) outParagraphs.push(...linesToParagraphs(bandRight));
  };

  for (const spanLine of orderedSpans) {
    flushBand(upperBound, spanLine.y);
    // Group consecutive spanning lines together into paragraphs when adjacent.
    outParagraphs.push(spanLine.text);
    upperBound = spanLine.y;
  }
  flushBand(upperBound, Number.NEGATIVE_INFINITY);

  return outParagraphs.filter(Boolean).join("\n\n");
}

function templateEdgeLine(line: string): string {
  return line
    .trim()
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function isStandalonePageLabel(line: string): boolean {
  const trimmed = line.trim();
  return STANDALONE_PAGE_NUM_RE.test(trimmed) || PAGE_OF_RE.test(trimmed);
}

/**
 * Removes standalone page numbers and running headers/footers that repeat
 * identically across many pages (preserving real body prose).
 */
export function stripRepeatedHeadersFooters(pages: SourcePassage[]): SourcePassage[] {
  if (pages.length === 0) return [];
  const headerCounts = new Map<string, number>();
  const footerCounts = new Map<string, number>();

  if (pages.length >= 4) {
    for (const page of pages) {
      const blocks = page.text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
      if (blocks.length >= 2) {
        const first = blocks[0];
        const last = blocks[blocks.length - 1];
        if (first.length <= 90) {
          const key = templateEdgeLine(first);
          headerCounts.set(key, (headerCounts.get(key) ?? 0) + 1);
        }
        if (last.length <= 90) {
          const key = templateEdgeLine(last);
          footerCounts.set(key, (footerCounts.get(key) ?? 0) + 1);
        }
      }
    }
  }

  const repeatThreshold = Math.max(3, Math.floor(pages.length * 0.4));
  const repeatedHeaders = new Set(
    [...headerCounts.entries()].filter(([, count]) => count >= repeatThreshold).map(([k]) => k),
  );
  const repeatedFooters = new Set(
    [...footerCounts.entries()].filter(([, count]) => count >= repeatThreshold).map(([k]) => k),
  );

  return pages
    .map((page) => {
      const blocks = page.text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
      while (blocks.length >= 2) {
        const first = blocks[0];
        if (
          isStandalonePageLabel(first) ||
          (first.length <= 90 && repeatedHeaders.has(templateEdgeLine(first)))
        ) {
          blocks.shift();
        } else {
          break;
        }
      }
      while (blocks.length >= 2) {
        const last = blocks[blocks.length - 1];
        if (
          isStandalonePageLabel(last) ||
          (last.length <= 90 && repeatedFooters.has(templateEdgeLine(last)))
        ) {
          blocks.pop();
        } else {
          break;
        }
      }
      return { page: page.page, text: blocks.join("\n\n").trim() };
    })
    .filter((page) => page.text.length > 0);
}

async function resolveOutlinePage(
  doc: { getDestination: (name: string) => Promise<unknown>; getPageIndex: (ref: unknown) => Promise<number> },
  dest: unknown,
): Promise<number | null> {
  try {
    const resolved = typeof dest === "string" ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(resolved) || !resolved[0]) return null;
    const index = await doc.getPageIndex(resolved[0]);
    return Number.isInteger(index) && index >= 0 ? index + 1 : null;
  } catch {
    return null;
  }
}

async function flattenOutline(
  doc: { getDestination: (name: string) => Promise<unknown>; getPageIndex: (ref: unknown) => Promise<number> },
  items: { title?: string; dest?: unknown; items?: unknown[] }[] | null,
  out: PdfOutlineEntry[],
  maxEntries = 40,
  depth = 0,
  maxDepth = 16,
): Promise<void> {
  if (!items || out.length >= maxEntries || depth > maxDepth) return;
  for (const item of items) {
    if (out.length >= maxEntries) return;
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (title) {
      const page = await resolveOutlinePage(doc, item.dest);
      if (page !== null) out.push({ title, page });
    }
    if (Array.isArray(item.items) && item.items.length > 0) {
      await flattenOutline(
        doc,
        item.items as { title?: string; dest?: unknown; items?: unknown[] }[],
        out,
        maxEntries,
        depth + 1,
        maxDepth,
      );
    }
  }
}

/**
 * Extracts coordinate-aware reading-order text, metadata, and bookmarks from a PDF buffer
 * using pdfjs-dist (legacy Node build). Zero Python or external API cost.
 */
export async function extractPdfPagesAndOutline(
  data: Uint8Array,
  maxPages = 600,
): Promise<ExtractedPdfResult> {
  // Dynamically import legacy pdfjs-dist build already shipped with pdf-parse.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: pdfjs.VerbosityLevel?.ERRORS ?? 0,
  });

  const doc = await loadingTask.promise;
  try {
    const totalPages = doc.numPages;
    if (totalPages > maxPages) {
      return { pages: [], totalPages, info: {}, outline: [] };
    }

    const meta = await doc.getMetadata().catch(() => null);
    const rawInfo = (meta?.info ?? {}) as Record<string, unknown>;
    const info = {
      title: typeof rawInfo.Title === "string" ? rawInfo.Title.trim() : undefined,
      author: typeof rawInfo.Author === "string" ? rawInfo.Author.trim() : undefined,
    };

    const rawPages: SourcePassage[] = [];
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent({ includeMarkedContent: false });
        const runs: PositionedRun[] = [];
        for (const item of content.items as {
          str?: string;
          transform?: number[];
          width?: number;
          height?: number;
          hasEOL?: boolean;
        }[]) {
          if (typeof item.str !== "string") continue;
          const t = item.transform ?? [1, 0, 0, 1, 0, 0];
          const fontSize = Math.hypot(t[0], t[1]) || Math.hypot(t[2], t[3]) || Math.abs(item.height ?? 0) || 12;
          runs.push({
            str: item.str,
            x: t[4] ?? 0,
            y: t[5] ?? 0,
            width: Math.max(0, item.width ?? 0),
            height: Math.abs(item.height ?? fontSize),
            fontSize,
            hasEOL: item.hasEOL,
          });
        }
        const text = extractTextFromRuns(runs, viewport.width);
        if (text.trim()) {
          rawPages.push({ page: pageNum, text });
        }
      } finally {
        page.cleanup();
      }
    }

    const outline: PdfOutlineEntry[] = [];
    try {
      const rawOutline = await doc.getOutline();
      await flattenOutline(
        {
          getDestination: (name) => doc.getDestination(name),
          getPageIndex: (ref) => doc.getPageIndex(ref as Parameters<typeof doc.getPageIndex>[0]),
        },
        rawOutline as { title?: string; dest?: unknown; items?: unknown[] }[] | null,
        outline,
      );
    } catch {
      // Outline is optional; ignore malformed bookmark trees.
    }

    const pages = stripRepeatedHeadersFooters(rawPages);
    return { pages, totalPages, info, outline };
  } finally {
    await doc.destroy();
  }
}
