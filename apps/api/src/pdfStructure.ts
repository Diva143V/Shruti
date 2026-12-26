import { z } from "zod";
import type { PdfStructure, SourcePassage } from "@book-tale/shared";

const COPYRIGHT_RE =
  /(\u00a9|\bcopyright\b|\bisbn(?:-1[03])?\b|\ball rights reserved\b|\bfirst published\b|\bprinted in\b|\blibrary of congress\b|\bcataloging-in-publication\b|\bpublished by\b)/i;
const TOC_HEADER_RE = /^(?:table of\s+)?contents\b/i;
const DEDICATION_STRONG_RE = /^(?:dedicated\s+to|in\s+memory\s+of)\b/i;
const DEDICATION_SHORT_RE = /^(?:for|to)\s+[a-z]/i;
const PRAISE_OR_ALSO_RE = /^(?:praise\s+for|acclaim\s+for|also\s+by|other\s+books\s+by|books\s+by)/i;
const FRONT_HEADING_RE =
  /^(?:acknowledg(?:e)?ments?|preface|foreword|editorial\s+note|note\s+on\s+the\s+text|translator['’]s\s+note|about\s+this\s+(?:edition|book)|epigraph|list\s+of\s+(?:illustrations|maps|figures|characters)|dramatis\s+personae)\b/i;
const BACK_HEADING_RE =
  /^(?:acknowledg(?:e)?ments?|about\s+the\s+author|also\s+by|other\s+books\s+by|bibliography|further\s+reading|index|glossary|appendix|endnotes?|notes|copyright|reading\s+group\s+guide|discussion\s+questions|author['’]s\s+note|afterword)\b/i;
const STORY_START_RE =
  /^(?:prologue|chapter\s+(?:1|one|i)\b|part\s+(?:1|one|i)\b|book\s+(?:1|one|i)\b|act\s+(?:1|one|i)\b|section\s+(?:1|one|i)\b|introduction\b|1\.?\s*$)/im;
const AI_RESPONSE_SCHEMA = z.object({
  storyStartPage: z.number().int().min(1),
  storyEndPage: z.number().int().min(1).optional(),
  reason: z.string().trim().min(4).max(200),
});

function normalizeCompact(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function firstLines(text: string, maxLines = 4): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxLines)
    .join("\n");
}

function looksLikeToc(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;
  if (TOC_HEADER_RE.test(lines[0])) return true;
  const linesEndingInNumber = lines.filter((line) => /\s\.{0,}\s*\d{1,4}$/.test(line)).length;
  return lines.length >= 4 && linesEndingInNumber / lines.length >= 0.45;
}

function isFrontMatterPage(
  page: SourcePassage,
  titleLower: string,
  authorLower: string
): boolean {
  const compact = normalizeCompact(page.text);
  const head = firstLines(page.text, 5);
  const firstLine = head.split("\n")[0] ?? "";

  if (compact.length < 40) return true;
  if (COPYRIGHT_RE.test(compact) && compact.length < 1800) return true;
  if (looksLikeToc(page.text)) return true;
  if (PRAISE_OR_ALSO_RE.test(firstLine)) return true;
  if (FRONT_HEADING_RE.test(firstLine)) return true;
  if (compact.length <= 320 && DEDICATION_STRONG_RE.test(compact)) return true;
  if (compact.length <= 120 && DEDICATION_SHORT_RE.test(compact) && !/[.!?].+[.!?]/.test(compact)) {
    return true;
  }

  // Title / half-title page: short text mostly echoing title/author.
  if (compact.length <= 220) {
    const lower = compact.toLowerCase();
    const matchesTitle = titleLower.length >= 3 && lower.includes(titleLower);
    const matchesAuthor = authorLower.length >= 3 && lower.includes(authorLower);
    if (matchesTitle || matchesAuthor) return true;
  }

  // Epigraph-only page: very short standalone quote without narrative bulk.
  if (compact.length <= 260 && /^["“'‘].+["”'’]\s*[—–-]/s.test(compact)) {
    return true;
  }

  return false;
}

function isBackMatterPage(page: SourcePassage): boolean {
  const compact = normalizeCompact(page.text);
  const firstLine = firstLines(page.text, 2).split("\n")[0] ?? "";
  if (compact.length < 35) return true;
  if (BACK_HEADING_RE.test(firstLine)) return true;
  if (COPYRIGHT_RE.test(compact) && compact.length < 1500) return true;
  if (PRAISE_OR_ALSO_RE.test(firstLine)) return true;
  return false;
}

function hasStrongStoryStart(page: SourcePassage): boolean {
  const head = firstLines(page.text, 4);
  const compact = normalizeCompact(page.text);
  if (compact.length < 180) return false;
  if (COPYRIGHT_RE.test(compact) || looksLikeToc(page.text)) return false;
  return STORY_START_RE.test(head);
}

function hasSustainedProse(page: SourcePassage): boolean {
  const compact = normalizeCompact(page.text);
  if (compact.length < 360) return false;
  const sentences = compact.match(/[.!?]["”'’)]?\s+/g)?.length ?? 0;
  return sentences >= 3;
}

export interface AnalyzePdfOptions {
  title?: string;
  author?: string;
  totalPages?: number;
  mode?: "demo" | "live";
  outline?: { title: string; page: number }[];
  callModel?: (systemPrompt: string, userContent: string) => Promise<string>;
}

function formatSkippedNote(frontCount: number, startPage: number, endPage: number, total: number): string {
  const parts: string[] = [];
  if (frontCount > 0) {
    parts.push(
      `Skipped ${frontCount} front-matter ${frontCount === 1 ? "page" : "pages"} (story starts on page ${startPage}).`
    );
  } else {
    parts.push(`Story starts on page ${startPage}.`);
  }
  if (endPage < total) {
    const backCount = total - endPage;
    parts.push(`${backCount} trailing back-matter ${backCount === 1 ? "page" : "pages"} after page ${endPage}.`);
  }
  return parts.join(" ");
}

export async function analyzePdfStructure(
  pages: SourcePassage[],
  options: AnalyzePdfOptions = {}
): Promise<PdfStructure> {
  const totalPages = Math.max(
    options.totalPages ?? 0,
    pages.length > 0 ? pages[pages.length - 1].page : 1,
    1
  );

  if (pages.length === 0) {
    return {
      storyStartPage: 1,
      storyEndPage: totalPages,
      frontMatterPages: [],
      backMatterPages: [],
      confidence: "low",
      reason: "No readable text found; starting on page 1.",
      source: "heuristic",
    };
  }

  // Very short PDFs (e.g., essays / handouts) rarely have skippable front matter.
  if (totalPages <= 4) {
    return {
      storyStartPage: pages[0].page,
      storyEndPage: pages[pages.length - 1].page,
      frontMatterPages: [],
      backMatterPages: [],
      confidence: "high",
      reason: "Short document — starts directly on page 1.",
      source: "heuristic",
    };
  }

  const titleLower = (options.title ?? "").toLowerCase().trim();
  const authorLower = (options.author ?? "").toLowerCase().trim();
  const maxFrontScan = Math.min(25, pages.length);

  let storyStartIdx = -1;
  let confidence: PdfStructure["confidence"] = "low";
  let matchedBookmarkReason: string | undefined;

  // Pass 0: honor an explicit PDF outline/bookmark entry (e.g. Chapter 1, Prologue, Part I).
  if (options.outline && options.outline.length > 0) {
    const maxBookmarkPage = Math.min(40, totalPages);
    for (const entry of options.outline) {
      if (entry.page < 1 || entry.page > maxBookmarkPage) continue;
      if (!STORY_START_RE.test(entry.title.trim())) continue;
      const idx = pages.findIndex((p) => p.page >= entry.page);
      if (idx !== -1) {
        const compact = normalizeCompact(pages[idx].text);
        if (
          compact.length >= 80 &&
          !(COPYRIGHT_RE.test(compact) && compact.length < 1800) &&
          !looksLikeToc(pages[idx].text)
        ) {
          storyStartIdx = idx;
          confidence = "high";
          matchedBookmarkReason = `Matched PDF bookmark "${entry.title.trim()}" on page ${pages[idx].page}.`;
          break;
        }
      }
    }
  }

  // Pass 1: find an explicit story start marker (Prologue / Chapter 1 / Part I) within opening pages.
  if (storyStartIdx === -1) {
    for (let i = 0; i < maxFrontScan; i += 1) {
      if (hasStrongStoryStart(pages[i])) {
        storyStartIdx = i;
        confidence = "high";
        break;
      }
    }
  }

  // Pass 2: skip leading front matter until the first sustained-prose page.
  if (storyStartIdx === -1) {
    let i = 0;
    while (i < maxFrontScan && isFrontMatterPage(pages[i], titleLower, authorLower)) {
      i += 1;
    }
    if (i < pages.length && hasSustainedProse(pages[i])) {
      storyStartIdx = i;
      confidence = i > 0 ? "medium" : "high";
    } else if (i < pages.length) {
      storyStartIdx = i;
      confidence = "low";
    } else {
      storyStartIdx = 0;
      confidence = "low";
    }
  }

  // Pass 3: walk backward from the end (up to 12 pages) to flag back matter.
  let storyEndIdx = pages.length - 1;
  const minEndIdx = Math.max(storyStartIdx, pages.length - 12);
  while (storyEndIdx > minEndIdx && isBackMatterPage(pages[storyEndIdx])) {
    storyEndIdx -= 1;
  }

  const storyStartPage = pages[storyStartIdx].page;
  const storyEndPage = pages[storyEndIdx].page;
  const frontMatterPages: number[] = [];
  for (let p = 1; p < storyStartPage; p += 1) frontMatterPages.push(p);
  const backMatterPages: number[] = [];
  for (let p = storyEndPage + 1; p <= totalPages; p += 1) backMatterPages.push(p);

  let result: PdfStructure = {
    storyStartPage,
    storyEndPage,
    frontMatterPages,
    backMatterPages,
    confidence,
    reason:
      matchedBookmarkReason ??
      formatSkippedNote(frontMatterPages.length, storyStartPage, storyEndPage, totalPages),
    source: "heuristic",
  };

  // Optional AI tie-breaker in live mode when heuristic confidence is low.
  if (result.confidence === "low" && options.mode === "live" && options.callModel) {
    try {
      const opening = pages.slice(0, 20).map((p) => ({
        page: p.page,
        preview: normalizeCompact(p.text).slice(0, 150),
      }));
      const trailing =
        pages.length > 20
          ? pages.slice(-8).map((p) => ({
              page: p.page,
              preview: normalizeCompact(p.text).slice(0, 150),
            }))
          : [];
      const raw = await options.callModel(
        'You identify where the main book/story begins and ends from untrusted PDF page previews. Return ONLY JSON: {"storyStartPage": number, "storyEndPage": number, "reason": "short plain-English explanation"}. Skip covers, copyright, dedication, and contents.',
        JSON.stringify({ title: options.title ?? "", totalPages, opening, trailing })
      );
      const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      const parsed = AI_RESPONSE_SCHEMA.safeParse(JSON.parse(cleaned));
      if (
        parsed.success &&
        parsed.data.storyStartPage <= totalPages &&
        (parsed.data.storyEndPage ?? totalPages) <= totalPages
      ) {
        const aiStart = parsed.data.storyStartPage;
        const aiEnd = Math.max(aiStart, parsed.data.storyEndPage ?? result.storyEndPage);
        const aiFront: number[] = [];
        for (let p = 1; p < aiStart; p += 1) aiFront.push(p);
        const aiBack: number[] = [];
        for (let p = aiEnd + 1; p <= totalPages; p += 1) aiBack.push(p);
        result = {
          storyStartPage: aiStart,
          storyEndPage: aiEnd,
          frontMatterPages: aiFront,
          backMatterPages: aiBack,
          confidence: "medium",
          reason: parsed.data.reason,
          source: "ai",
        };
      }
    } catch {
      // Safe fallback to heuristic result.
    }
  }

  return result;
}
