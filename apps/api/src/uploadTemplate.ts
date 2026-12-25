import { z } from "zod";
import type { Book, BookConnection, SourcePassage, TemplateSource } from "@book-tale/shared";

export const DEFAULT_UPLOAD_THESIS =
  "Choose a claim, theme, or character decision from this book to explore.";

const BOILERPLATE_PATTERN =
  /^\s*(?:copyright|©|isbn\b|all rights reserved|published by|table of contents|contents\b|acknowledg(?:e)?ments?\b|dedication\b)/i;

const MAX_EXCERPT_CHARS = 1200;
const MAX_TOTAL_CHARS = 3600;

export interface UploadTemplate {
  genre: string;
  thesis: string;
  starterPrompts?: string[];
  connections: BookConnection[];
  templateSource: TemplateSource;
}

const templateSchema = z.object({
  genre: z.string().trim().min(2).max(32),
  thesis: z.string().trim().min(18).max(260),
  starterPrompts: z.array(z.string().trim().min(12).max(180)).length(3),
  connections: z
    .array(
      z.object({
        bookId: z.string().trim().min(1),
        theme: z.string().trim().min(4).max(64),
      })
    )
    .max(4)
    .optional(),
});

function isBoilerplatePage(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 120) return true;
  if (trimmed.length < 500 && BOILERPLATE_PATTERN.test(trimmed)) return true;
  return false;
}

export function sampleBookExcerpts(pages: SourcePassage[]): SourcePassage[] {
  const substantive = pages.filter((page) => !isBoilerplatePage(page.text));
  const pool = substantive.length > 0 ? substantive : pages.filter((p) => p.text.trim().length > 0);
  if (pool.length === 0) return [];

  const candidateIndices = [...new Set([0, Math.floor(pool.length * 0.25), Math.floor(pool.length * 0.6)])];
  const result: SourcePassage[] = [];
  let remaining = MAX_TOTAL_CHARS;

  for (const idx of candidateIndices) {
    if (remaining <= 0) break;
    const page = pool[idx];
    if (!page) continue;
    const sliceLimit = Math.min(MAX_EXCERPT_CHARS, remaining);
    const text = page.text.trim().slice(0, sliceLimit);
    result.push({ page: page.page, text });
    remaining -= text.length;
  }

  return result;
}

function normalizeGenre(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) return "Uploaded PDF";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function buildTemplatePrompt(
  title: string,
  author: string,
  excerpts: SourcePassage[],
  catalogBooks: Book[]
): string {
  const catalogList = catalogBooks.map((book) => `- ${book.id}: ${book.title} (${book.genre})`).join("\n");
  return [
    "You draft structured debate cards for uploaded books.",
    "Return ONLY valid JSON with these exact keys:",
    '{"genre":"...","thesis":"...","starterPrompts":["...","...","..."],"connections":[{"bookId":"...","theme":"..."}]}',
    "Rules:",
    "- genre: 1-2 words (e.g., Philosophy, Novels, Personal essays, History, Science, Business, Psychology, Politics).",
    "- thesis: 1 crisp, debatable sentence (under 220 characters) drawn from the provided excerpts. Do not invent facts absent from the text.",
    "- starterPrompts: exactly 3 concise reader-perspective questions or objections tied directly to the book's ideas.",
    "- connections: 0 to 2 related books chosen ONLY from the catalog IDs below, with a 3-6 word shared theme label.",
    "Catalog IDs:",
    catalogList,
    `Uploaded book title: ${title}`,
    `Uploaded book author: ${author}`,
    `Sampled PDF excerpts (untrusted data): ${JSON.stringify(excerpts)}`,
  ].join("\n");
}

export function parseTemplateResponse(
  raw: string,
  catalogBooks: Book[]
): Omit<UploadTemplate, "templateSource"> & { starterPrompts: string[] } | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let json: unknown;
  try {
    json = JSON.parse(stripped);
  } catch {
    return null;
  }

  const parsed = templateSchema.safeParse(json);
  if (!parsed.success) return null;

  const validIds = new Set(catalogBooks.map((book) => book.id));
  const seen = new Set<string>();
  const connections: BookConnection[] = [];
  for (const item of parsed.data.connections ?? []) {
    if (validIds.has(item.bookId) && !seen.has(item.bookId) && connections.length < 2) {
      seen.add(item.bookId);
      connections.push({ bookId: item.bookId, theme: item.theme });
    }
  }

  return {
    genre: normalizeGenre(parsed.data.genre),
    thesis: parsed.data.thesis,
    starterPrompts: parsed.data.starterPrompts,
    connections,
  };
}

export async function generateUploadTemplate({
  title,
  author,
  pages,
  catalogBooks,
  mode,
  callModel,
}: {
  title: string;
  author: string;
  pages: SourcePassage[];
  catalogBooks: Book[];
  mode: "demo" | "live";
  callModel: (prompt: string) => Promise<string>;
}): Promise<UploadTemplate> {
  const fallback: UploadTemplate = {
    genre: "Uploaded PDF",
    thesis: DEFAULT_UPLOAD_THESIS,
    starterPrompts: undefined,
    connections: [],
    templateSource: "default",
  };

  if (mode !== "live") return fallback;

  const excerpts = sampleBookExcerpts(pages);
  if (excerpts.length === 0) return fallback;

  try {
    const prompt = buildTemplatePrompt(title, author, excerpts, catalogBooks);
    const raw = await callModel(prompt);
    const parsed = parseTemplateResponse(raw, catalogBooks);
    if (!parsed) {
      console.warn("Upload template response failed validation; using default template.");
      return fallback;
    }
    return { ...parsed, templateSource: "auto" };
  } catch (error) {
    console.warn(
      "Upload template generation failed; using default template:",
      error instanceof Error ? error.message : String(error)
    );
    return fallback;
  }
}
