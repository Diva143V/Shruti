import type express from "express";
import type { AppConfig } from "../config.js";
import { books, getBookById } from "../books.js";
import { generateDigest } from "../debate.js";
import { deriveGroupHash } from "../memory.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import { getUpload } from "../uploads.js";

export function readBookIdParam(value: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? "") : value;
}

export function readGroupCodeHeader(req: express.Request): string {
  const raw = req.headers["x-group-code"];
  return typeof raw === "string" ? raw.trim() : "";
}

export async function resolveBook(owner: string, bookId: string) {
  const uploaded = await getUpload(owner, bookId);
  const book = getBookById(bookId) || books.find((item) => item.id === bookId) || uploaded?.book;
  return { book, uploaded };
}

export async function digestForRequest(
  config: AppConfig,
  workflow: ReturnType<typeof createMemoryWorkflow>,
  book: Parameters<typeof generateDigest>[0],
  sources: Parameters<typeof generateDigest>[1],
  signal: AbortSignal,
  groupCode?: string,
  apiKey?: string,
  skipCache = false,
  customPrompt?: string
) {
  signal.throwIfAborted();
  const useGroup = Boolean(groupCode && book.source === "sample" && config.hindsightMode !== "off");
  const groupKey = useGroup ? deriveGroupHash(groupCode!) : undefined;
  const groupRevision = useGroup ? await workflow.groupRevision(groupCode!, book.id) : undefined;
  signal.throwIfAborted();
  return generateDigest(book, sources, {
    mode: config.sarvamMode,
    groupKey,
    groupRevision,
    apiKey,
    skipCache,
    customPrompt,
    resolveGroupTensions: useGroup
      ? () => workflow.groupTensions(groupCode!, book.id, signal)
      : undefined,
    signal,
  });
}
