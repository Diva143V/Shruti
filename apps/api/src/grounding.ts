import type { CitationCheck, GroundingStatus, SourcePassage } from "@book-tale/shared";

const SYCOPHANCY_PATTERNS: readonly { label: string; pattern: RegExp }[] = [
  { label: "great point", pattern: /\b(?:that['’]s a |what a )?great point\b/i },
  { label: "excellent point", pattern: /\b(?:that['’]s an |what an )?excellent point\b/i },
  { label: "absolutely right", pattern: /\byou['’]?re\s+absolutely\s+right\b|\byou\s+are\s+absolutely\s+right\b/i },
  { label: "completely right", pattern: /\byou['’]?re\s+completely\s+right\b|\byou\s+are\s+completely\s+right\b/i },
  { label: "brilliant question", pattern: /\b(?:that['’]s a |what a )?brilliant\s+(?:question|observation|insight)\b/i },
  { label: "completely agree", pattern: /\bi\s+(?:completely|totally|wholeheartedly)\s+agree\b/i },
  { label: "spot on", pattern: /\byou['’]?re\s+spot\s+on\b|\bthat['’]s\s+spot\s+on\b/i },
  { label: "fascinating point", pattern: /\b(?:that['’]s a )?fascinating\s+(?:point|observation|take)\b/i },
];

const INSUFFICIENT_EVIDENCE_PATTERN =
  /insufficient[_\s]evidence|don['’]t\s+have\s+enough\s+(?:evidence|context|text|information)|not\s+covered\s+in\s+(?:these|the\s+provided|the\s+supplied|the\s+retrieved)\s+passages|passages\s+(?:do\s+not|don['’]t)\s+(?:cover|address|mention)/i;

export function extractCitedPages(text: string): number[] {
  const pages = new Set<number>();

  // Match ranges like "pp. 3-5" or "pages 3–5"
  const rangePattern = /\b(?:pdf\s+)?(?:pages?|pp\.?)\s*(\d+)\s*[-–—]\s*(\d+)\b/gi;
  for (const match of text.matchAll(rangePattern)) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (Number.isInteger(start) && Number.isInteger(end) && start > 0 && end >= start && end - start <= 50) {
      for (let page = start; page <= end; page += 1) {
        pages.add(page);
      }
    }
  }

  // Match single citations like "PDF page 2", "page 2", "p. 2", "[p. 2]"
  const singlePattern = /(?:\[\s*|\b)(?:pdf\s+)?(?:pages?|p\.?)\s*(\d+)\b/gi;
  for (const match of text.matchAll(singlePattern)) {
    const page = Number(match[1]);
    if (Number.isInteger(page) && page > 0) {
      pages.add(page);
    }
  }

  return [...pages].sort((a, b) => a - b);
}

export function extractQuotes(text: string): string[] {
  const quotes: string[] = [];
  // Match paired ASCII and curly double-quote spans independently so a short
  // quoted term like "fair" consumes its own pair instead of bleeding forward.
  const pattern = /"([^"\n]{1,400})"|“([^”\n]{1,400})”/g;
  for (const match of text.matchAll(pattern)) {
    const raw = match[1] ?? match[2] ?? "";
    const cleaned = raw.trim().replace(/[.,;:!?]+$/, "");
    if (cleaned.length >= 18) {
      quotes.push(cleaned);
    }
  }
  return [...new Set(quotes)];
}

export function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectSycophancy(text: string): string[] {
  const flags: string[] = [];
  for (const entry of SYCOPHANCY_PATTERNS) {
    if (entry.pattern.test(text)) {
      flags.push(entry.label);
    }
  }
  return flags;
}

export function verifyReply(
  reply: string,
  sources: SourcePassage[],
  isUploadedPdf: boolean
): CitationCheck {
  const citedPages = extractCitedPages(reply);
  const suppliedPages = new Set(sources.map((source) => source.page));
  const verifiedPages = citedPages.filter((page) => suppliedPages.has(page));
  const unverifiedPages = citedPages.filter((page) => !suppliedPages.has(page));

  const normalizedCorpus = normalizeForMatch(sources.map((source) => source.text).join(" "));
  const quotedSpans = extractQuotes(reply);
  const flaggedQuotes = quotedSpans.filter((quote) => {
    const normalizedQuote = normalizeForMatch(quote);
    if (!normalizedQuote) return false;
    return !normalizedCorpus.includes(normalizedQuote);
  });

  const sycophancyFlags = detectSycophancy(reply);
  const mentionsInsufficient = INSUFFICIENT_EVIDENCE_PATTERN.test(reply);
  const insufficientEvidence = isUploadedPdf && (sources.length === 0 || mentionsInsufficient);

  let status: GroundingStatus;
  if (unverifiedPages.length > 0 || (isUploadedPdf && flaggedQuotes.length > 0)) {
    status = "unverified_citations";
  } else if (!isUploadedPdf) {
    status = "no_source_pdf";
  } else if (insufficientEvidence) {
    status = "insufficient_evidence";
  } else {
    status = "grounded";
  }

  return {
    citedPages,
    verifiedPages,
    unverifiedPages,
    flaggedQuotes: isUploadedPdf ? flaggedQuotes : [],
    insufficientEvidence,
    sycophancyFlags,
    status,
  };
}
