import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFParse } from "pdf-parse";
import type { Book, SourcePassage } from "@book-tale/shared";
const root = process.env.UPLOAD_DIR || fileURLToPath(new URL("../../../data/uploads", import.meta.url));
export interface UploadedBook { book: Book; pages: SourcePassage[] }
export class UploadError extends Error {}
export async function listUploads(owner: string): Promise<Book[]> {
  const directory = join(root, owner);
  await mkdir(directory, { recursive: true });
  const names = await readdir(directory);
  const records = await Promise.all(names.filter(name => /^[a-f0-9-]{36}$/.test(name)).map(async id => {
    const record: UploadedBook = JSON.parse(await readFile(join(directory, id, "book.json"), "utf8"));
    return record.book;
  }));
  return records.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}
export async function getUpload(owner: string, id: string): Promise<UploadedBook | undefined> {
  if (!/^[a-f0-9-]{36}$/.test(id)) return undefined;
  try { return JSON.parse(await readFile(join(root, owner, id, "book.json"), "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
export async function createUpload(owner: string, file: Express.Multer.File): Promise<Book> {
  if (!file.originalname.toLowerCase().endsWith(".pdf") || file.buffer.subarray(0, 1024).indexOf("%PDF-") < 0) throw new UploadError("Choose a valid PDF file.");
  const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
  let record: UploadedBook;
  try {
    const info = await parser.getInfo();
    if (info.total > 600) throw new UploadError("This PDF has more than 600 pages. Upload a shorter book or an excerpt.");
    const result = await parser.getText();
    const pages = result.pages.map(page => ({ page: page.num, text: page.text.trim() })).filter(page => page.text.length > 0);
    const length = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (length < 80) throw new UploadError("We couldn't find readable text. Upload a text-based PDF. Scanned pages need OCR first.");
    if (length > 3_000_000) throw new UploadError("This PDF contains too much text. Upload a shorter excerpt.");
    const title = typeof info.info?.Title === "string" && info.info.Title.trim() ? info.info.Title.trim().slice(0, 160) : file.originalname.replace(/\.pdf$/i, "").slice(0, 160);
    const author = typeof info.info?.Author === "string" && info.info.Author.trim() ? info.info.Author.trim().slice(0, 120) : "Your uploaded book";
    record = {
      book: { id: randomUUID(), title, author, source: "upload", genre: "Uploaded PDF", pageCount: info.total, createdAt: new Date().toISOString(), thesis: "Choose a claim, theme, or character decision from this book to explore.", reference: "Relevant passages from your PDF will be used during the debate. Page references follow the PDF's page order." },
      pages
    };
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError("This PDF couldn't be read. Try an unlocked, text-based PDF.");
  } finally { await parser.destroy(); }
  const directory = join(root, owner);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, ".pending-" + record.book.id);
  await mkdir(temporary);
  try {
    await writeFile(join(temporary, "book.json"), JSON.stringify(record));
    await writeFile(join(temporary, "original.pdf"), file.buffer);
    await rename(temporary, join(directory, record.book.id));
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
  return record.book;
}
const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "what", "which", "who", "when", "where",
  "why", "how", "about", "into", "their", "there", "they", "them", "these",
  "those", "your", "you", "our", "should", "would", "could", "does", "did",
  "can", "will", "just", "more", "some", "any", "than", "then", "also", "been",
]);

export function selectPassages(pages: SourcePassage[], query: string): SourcePassage[] {
  const rawTerms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])];
  const terms = rawTerms.filter((term) => !STOPWORDS.has(term));
  const activeTerms = terms.length > 0 ? terms : rawTerms;
  const chunks = pages.flatMap((page) => {
    const sections: SourcePassage[] = [];
    for (let start = 0; start < page.text.length; start += 1000) {
      sections.push({ page: page.page, text: page.text.slice(start, start + 1200) });
    }
    return sections;
  });
  const scored = chunks
    .map((chunk, index) => {
      const lower = chunk.text.toLowerCase();
      const score = activeTerms.reduce((sum, term) => sum + (lower.includes(term) ? 1 : 0), 0);
      return { chunk, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  if (activeTerms.length > 0 && (scored[0]?.score ?? 0) === 0) {
    return [];
  }
  return scored.filter((item) => item.score > 0 || activeTerms.length === 0).slice(0, 5).map((item) => item.chunk);
}

