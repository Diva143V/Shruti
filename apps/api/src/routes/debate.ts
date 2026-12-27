import { Router } from "express";
import { z } from "zod";
import {
  RESPONSE_PROMPT_MAX_LENGTH,
  SOCRATIC_PERSONAS,
  type SocraticPersonaId,
} from "@book-tale/shared";
import type { AppConfig } from "../config.js";
import { debate, recap } from "../debate.js";
import {
  GroupMemoryError,
  logMemoryError,
  recallGroupMemory,
  recallReaderMemory,
  type GroupMemoryItem,
  type ReaderMemory,
} from "../memory.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { rethrowOrSend502, withRequestSignal } from "../middleware/requestContext.js";
import { selectPassages } from "../uploads.js";
import { hasSessionSarvamKey, resolveSarvamKey } from "../userKeys.js";
import { fetchVisvarupaVerses } from "../visvarupa.js";
import { digestForRequest, resolveBook } from "./helpers.js";

const personaIds = SOCRATIC_PERSONAS.map((p) => p.id) as [SocraticPersonaId, ...SocraticPersonaId[]];

const debateRequestSchema = z
  .object({
    bookId: z.string(),
    useMemory: z.boolean().optional(),
    groupCode: z.string().trim().min(4).max(128).optional(),
    customPrompt: z.string().trim().max(RESPONSE_PROMPT_MAX_LENGTH).optional(),
    persona: z.enum(personaIds).optional(),
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1).max(4000),
        })
      )
      .min(1)
      .max(24),
    interruptedSegment: z
      .object({
        segmentId: z.string().trim().min(1).max(64),
        text: z.string().trim().min(1).max(500),
        evidenceIds: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
      })
      .optional(),
  })
  .refine(
    (value) =>
      value.messages.every((message, index) => message.role === (index % 2 === 0 ? "user" : "assistant")) &&
      value.messages.at(-1)?.role === "user"
  );

const digestRequestSchema = z.object({
  bookId: z.string().trim().min(1).max(160),
  groupCode: z.string().trim().min(4).max(128).optional(),
  customPrompt: z.string().trim().max(RESPONSE_PROMPT_MAX_LENGTH).optional(),
});

const recapRequestSchema = z
  .object({
    bookId: z.string().trim().min(1).max(160),
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1).max(4000),
        })
      )
      .min(1)
      .max(24),
  })
  .refine(
    (value) =>
      value.messages.some((m) => m.role === "user") &&
      value.messages.every((m, i) => i === 0 || m.role !== value.messages[i - 1].role),
    "Provide alternating conversation messages including at least one user turn."
  );

export function createDebateRouter(options: {
  config: AppConfig;
  workflow: ReturnType<typeof createMemoryWorkflow>;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, workflow, limiter } = options;
  const memoryAdapter = workflow.adapter;
  const isGroupErr = (err: unknown) => err instanceof GroupMemoryError;

  router.post("/debate", limiter.rateLimit(30, "debate"), async (req, res) => {
    const parsed = debateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Provide a book and alternating conversation ending with a user message (maximum 24 messages).",
      });
      return;
    }
    const { bookId, messages, interruptedSegment } = parsed.data;
    await withRequestSignal(res, async (signal) => {
      try {
        const { book, uploaded } = await resolveBook(res.locals.owner, bookId);
        if (signal.aborted) return;
        if (!book) {
          res.status(404).json({ error: "Book not found. Choose a book from your library." });
          return;
        }
        const userOnlyQuery = messages
          .filter((m) => m.role === "user")
          .slice(-3)
          .map((m) => m.content)
          .join(" ");
        const sources = uploaded ? selectPassages(uploaded.pages, userOnlyQuery) : [];
        const query = messages.at(-1)!.content;
        const recallEnabled = config.hindsightMode !== "off" && parsed.data.useMemory !== false;
        const [readerMemories, groupMemories, verseRefs] = await Promise.all([
          recallEnabled
            ? recallReaderMemory(res.locals.owner, bookId, query, memoryAdapter, signal)
            : Promise.resolve<ReaderMemory[]>([]),
          recallEnabled && book.source === "sample" && parsed.data.groupCode
            ? recallGroupMemory(parsed.data.groupCode, bookId, query, memoryAdapter, signal)
            : Promise.resolve<GroupMemoryItem[]>([]),
          book.mcpCorpus ? fetchVisvarupaVerses(book, query, { signal }) : Promise.resolve([]),
        ]);
        if (signal.aborted) return;
        const result = await debate(book, messages, sources, {
          interruptedSegment,
          readerMemories,
          groupMemories,
          verseRefs,
          customPrompt: parsed.data.customPrompt,
          persona: parsed.data.persona,
          mode: config.sarvamMode,
          signal,
          apiKey: resolveSarvamKey(res.locals.owner, config.sarvamApiKey),
        });
        if (!res.destroyed && !res.writableEnded && !signal.aborted) {
          res.json(result);
        }
      } catch (error) {
        if (signal.aborted) return;
        rethrowOrSend502(error, res, "debate", "Unable to generate reply.", isGroupErr, logMemoryError);
      }
    });
  });

  router.post("/digest", limiter.rateLimit(15, "digest"), async (req, res) => {
    const parsed = digestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid bookId for the digest." });
      return;
    }
    const { bookId } = parsed.data;
    await withRequestSignal(res, async (signal) => {
      try {
        const { book, uploaded } = await resolveBook(res.locals.owner, bookId);
        if (signal.aborted) return;
        if (!book) {
          res.status(404).json({ error: "Book not found. Choose a book from your library." });
          return;
        }
        const sources = uploaded ? uploaded.pages.slice(0, 5) : [];
        const groupCode = book.source === "sample" ? parsed.data.groupCode : undefined;
        const digest = await digestForRequest(
          config,
          workflow,
          book,
          sources,
          signal,
          groupCode,
          resolveSarvamKey(res.locals.owner, config.sarvamApiKey),
          hasSessionSarvamKey(res.locals.owner),
          parsed.data.customPrompt
        );
        if (!res.destroyed && !res.writableEnded && !signal.aborted) res.json(digest);
      } catch (error) {
        if (signal.aborted) return;
        rethrowOrSend502(error, res, "digest", "Unable to generate digest.", isGroupErr, logMemoryError);
      }
    });
  });

  router.post("/recap", limiter.rateLimit(15, "recap"), async (req, res) => {
    const parsed = recapRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a bookId and conversation messages for the recap." });
      return;
    }
    const { bookId, messages } = parsed.data;
    await withRequestSignal(res, async (signal) => {
      try {
        const { book } = await resolveBook(res.locals.owner, bookId);
        if (signal.aborted) return;
        if (!book) {
          res.status(404).json({ error: "Book not found. Choose a book from your library." });
          return;
        }
        const result = await recap(book, messages, {
          mode: config.sarvamMode,
          signal,
          apiKey: resolveSarvamKey(res.locals.owner, config.sarvamApiKey),
        });
        if (!res.destroyed && !res.writableEnded && !signal.aborted) res.json(result);
      } catch (error) {
        if (signal.aborted) return;
        rethrowOrSend502(error, res, "recap", "Unable to generate recap.", isGroupErr, logMemoryError);
      }
    });
  });

  return router;
}
