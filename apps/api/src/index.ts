import express from "express";
import multer from "multer";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { books } from "./books.js";
import { debate, generateDigest, mode } from "./debate.js";
import {
  GroupMemoryError,
  clearReaderMemory,
  deriveGroupBankId,
  getMemoryAdapter,
  isCuratedBookId,
  listGroupMemoryQueue,
  nominateGroupMemory,
  recallGroupMemory,
  reflectGroupTensions,
  reflectReaderJourney,
  retainDebateMemory,
  reviewGroupMemory,
} from "./memory.js";
import { createUpload, deleteUpload, getUpload, getUploadCover, listUploads, selectPassages, UploadError } from "./uploads.js";

const config = loadConfig();
const memoryAdapter = getMemoryAdapter(config);
const app = express();
if (config.trustProxy) {
  app.set("trust proxy", 1);
}
app.use(express.json({ limit: "128kb" }));

const rateBuckets = new Map<string, number[]>();
function rateLimit(maxPerMinute: number, bucketName: string) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const key = `${bucketName}:${res.locals.owner || req.ip || "anon"}`;
    const now = Date.now();
    const recent = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMinute) {
      res.status(429).json({ error: "Too many requests. Please wait a moment and try again." });
      return;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    next();
  };
}
app.use("/api", (req, res, next) => {
  const existing = req.headers.cookie?.split(";").map(value => value.trim()).find(value => /^book_tale_owner=[a-f0-9]{64}$/.test(value));
  res.locals.owner = existing?.split("=")[1] || randomBytes(32).toString("hex");
  if (!existing) res.cookie("book_tale_owner", res.locals.owner, { httpOnly: true, sameSite: "strict", secure: req.secure, maxAge: 365 * 24 * 60 * 60 * 1000 });
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.get("/api/health", (_req, res) =>
  res.json({ status: "ok", mode, memoryMode: config.hindsightMode, voiceReady: false })
);
app.get("/api/books", async (_req, res) => res.json([...books, ...await listUploads(res.locals.owner)]));
app.get("/api/books/:id/cover", async (req, res) => {
  const cover = await getUploadCover(res.locals.owner, req.params.id);
  if (!cover) {
    res.status(404).json({ error: "Cover not found." });
    return;
  }
  res.setHeader("Content-Type", cover.mime);
  res.setHeader("Cache-Control", "private, max-age=86400");
  res.send(cover.data);
});
app.delete("/api/books/:id", async (req, res) => {
  const deleted = await deleteUpload(res.locals.owner, req.params.id);
  if (!deleted) {
    res.status(404).json({ error: "Uploaded book not found." });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 } });
app.post("/api/books/upload", rateLimit(10, "upload"), upload.single("file"), async (req, res) => {
  if (!req.file) { res.status(400).json({ error: "Select a PDF to upload." }); return; }
  res.status(201).json(await createUpload(res.locals.owner, req.file));
});
const requestSchema = z.object({
  bookId: z.string(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) })).min(1).max(24),
  interruptedSegment: z.object({
    segmentId: z.string().trim().min(1).max(64),
    text: z.string().trim().min(1).max(500),
    evidenceIds: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  }).optional(),
}).refine(value => value.messages.every((message, index) => message.role === (index % 2 === 0 ? "user" : "assistant")) && value.messages.at(-1)?.role === "user");
app.post("/api/debate", rateLimit(30, "debate"), async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Provide a book and alternating conversation ending with a user message (maximum 24 messages)." }); return; }
  const { bookId, messages, interruptedSegment } = parsed.data;
  const abortController = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) abortController.abort();
  };
  res.on("close", onClose);
  try {
    if (res.destroyed || res.writableEnded) return;
    const uploaded = await getUpload(res.locals.owner, bookId);
    if (res.destroyed || res.writableEnded || abortController.signal.aborted) return;
    const book = books.find(item => item.id === bookId) || uploaded?.book;
    if (!book) { res.status(404).json({ error: "Book not found. Choose a book from your library." }); return; }
    const userOnlyQuery = messages.filter(m => m.role === "user").slice(-3).map(m => m.content).join(" ");
    const sources = uploaded ? selectPassages(uploaded.pages, userOnlyQuery) : [];
    const result = await debate(book, messages, sources, {
      interruptedSegment,
      signal: abortController.signal,
    });
    if (!res.destroyed && !res.writableEnded && !abortController.signal.aborted) {
      res.json(result);
    }
  } catch (error) {
    if (res.destroyed || res.writableEnded || res.headersSent || abortController.signal.aborted) return;
    res.status(502).json({ error: error instanceof Error ? error.message : "Unable to generate reply." });
  } finally {
    res.off("close", onClose);
  }
});
const digestRequestSchema = z.object({
  bookId: z.string().trim().min(1).max(160),
  groupCode: z.string().trim().min(1).max(128).optional(),
});
app.post("/api/digest", rateLimit(15, "digest"), async (req, res) => {
  const parsed = digestRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a valid bookId for the digest." });
    return;
  }
  const { bookId, groupCode } = parsed.data;
  const uploaded = await getUpload(res.locals.owner, bookId);
  const book = books.find(item => item.id === bookId) || uploaded?.book;
  if (!book) {
    res.status(404).json({ error: "Book not found. Choose a book from your library." });
    return;
  }
  const sources = uploaded ? uploaded.pages.slice(0, 5) : [];
  try {
    const digest = await generateDigest(book, sources);
    if (groupCode && isCuratedBookId(bookId) && config.hindsightMode !== "off") {
      const groupTensions = await reflectGroupTensions(groupCode, bookId, memoryAdapter);
      res.json({ ...digest, groupTensions });
      return;
    }
    res.json(digest);
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Unable to generate digest." });
  }
});

const memoryRetainSchema = z.object({
  bookId: z.string().trim().min(1).max(160),
  bookTitle: z.string().trim().min(1).max(200),
  thesis: z.string().trim().min(1).max(1000),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) })).max(24),
  recapNote: z.string().trim().max(1000).optional(),
});
app.post("/api/memory/retain", rateLimit(20, "memory-retain"), async (req, res) => {
  const parsed = memoryRetainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide valid debate details to save to memory." });
    return;
  }
  await retainDebateMemory(res.locals.owner, parsed.data, memoryAdapter);
  res.status(202).json({ saved: true });
});
app.get("/api/memory/reflect", rateLimit(10, "memory-reflect"), async (_req, res) => {
  res.json(await reflectReaderJourney(res.locals.owner, memoryAdapter));
});
app.delete("/api/memory", rateLimit(10, "memory-clear"), async (_req, res) => {
  await clearReaderMemory(res.locals.owner, memoryAdapter);
  res.json({ cleared: true });
});

const groupNominateSchema = z.object({
  inviteCode: z.string().trim().min(1).max(128),
  bookId: z.string().trim().min(1).max(160),
  distilledArgument: z.string().trim().min(1).max(500),
  claimId: z.string().trim().min(1).max(64).optional(),
  counterQuestion: z.string().trim().min(1).max(300).optional(),
});
app.post("/api/groups/nominate", rateLimit(20, "group-nominate"), (req, res) => {
  const parsed = groupNominateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide an inviteCode, curated bookId, and distilledArgument." });
    return;
  }
  const item = nominateGroupMemory(parsed.data);
  res.status(201).json(item);
});

function readGroupCodeHeader(req: express.Request): string {
  const raw = req.headers["x-group-code"];
  return typeof raw === "string" ? raw.trim() : "";
}
function readBookIdParam(value: string | string[]): string {
  return Array.isArray(value) ? (value[0] ?? "") : value;
}
app.get("/api/groups/:bookId/queue", rateLimit(30, "group-queue"), (req, res) => {
  const groupCode = readGroupCodeHeader(req);
  const bookId = readBookIdParam(req.params.bookId);
  const items = listGroupMemoryQueue(groupCode, bookId);
  res.json({ items });
});

const groupReviewSchema = z.object({
  inviteCode: z.string().trim().min(1).max(128),
  itemId: z.string().trim().min(1).max(64),
  decision: z.enum(["approved", "rejected"]),
});
app.post("/api/groups/:bookId/review", rateLimit(20, "group-review"), async (req, res) => {
  const parsed = groupReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide inviteCode, itemId, and decision (approved or rejected)." });
    return;
  }
  const bookId = readBookIdParam(req.params.bookId);
  const updated = await reviewGroupMemory(
    parsed.data.inviteCode,
    bookId,
    parsed.data.itemId,
    parsed.data.decision,
    memoryAdapter
  );
  res.json(updated);
});

app.get("/api/groups/:bookId/digest", rateLimit(15, "group-digest"), async (req, res) => {
  const groupCode = readGroupCodeHeader(req);
  const bookId = readBookIdParam(req.params.bookId);
  deriveGroupBankId(groupCode, bookId);
  const book = books.find(item => item.id === bookId);
  if (!book) {
    res.status(404).json({ error: "Curated book not found." });
    return;
  }
  try {
    const [digest, groupTensions] = await Promise.all([
      generateDigest(book, []),
      reflectGroupTensions(groupCode, bookId, memoryAdapter),
    ]);
    res.json({ ...digest, groupTensions });
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Unable to generate group digest." });
  }
});

app.get("/api/groups/:bookId/recall", rateLimit(30, "group-recall"), async (req, res) => {
  const groupCode = readGroupCodeHeader(req);
  const bookId = readBookIdParam(req.params.bookId);
  deriveGroupBankId(groupCode, bookId);
  const query = typeof req.query.q === "string" ? req.query.q : "";
  const items = await recallGroupMemory(groupCode, bookId, query, memoryAdapter);
  res.json({ items });
});

app.use(express.static(fileURLToPath(new URL("../../web/dist", import.meta.url))));
app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof multer.MulterError) res.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "This file is too large. Choose a PDF under 20 MB." : "Upload one PDF at a time." });
  else if (error instanceof UploadError) res.status(422).json({ error: error.message });
  else if (error instanceof GroupMemoryError) res.status(error.status).json({ error: error.message });
  else if (error instanceof SyntaxError || "status" in error) res.status(400).json({ error: "Invalid request body." });
  else { console.error(error.message); res.status(500).json({ error: "We couldn't complete that request. Please try again." }); }
});
const server = app.listen(config.port, config.host, () =>
  console.log(`Book Tale API running at http://${config.host}:${config.port} (${mode})`)
);
function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down gracefully…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

