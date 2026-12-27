import { Router } from "express";
import { z } from "zod";
import { getBookById } from "../books.js";
import type { AppConfig } from "../config.js";
import { deriveGroupBankId, GroupMemoryError, logMemoryError } from "../memory.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { rethrowOrSend502, withRequestSignal } from "../middleware/requestContext.js";
import { hasSessionSarvamKey, resolveSarvamKey } from "../userKeys.js";
import { digestForRequest, readBookIdParam, readGroupCodeHeader } from "./helpers.js";

const groupNominateSchema = z.object({
  inviteCode: z.string().trim().min(4).max(128),
  bookId: z.string().trim().min(1).max(160),
  distilledArgument: z.string().trim().min(1).max(280),
  claimId: z.string().trim().min(1).max(64).optional(),
  counterQuestion: z.string().trim().max(200).optional(),
});

const groupReviewSchema = z.object({
  inviteCode: z.string().trim().min(4).max(128),
  itemId: z.string().trim().min(1).max(64),
  decision: z.enum(["approved", "rejected"]),
});

export function createGroupsRouter(options: {
  config: AppConfig;
  workflow: ReturnType<typeof createMemoryWorkflow>;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, workflow, limiter } = options;
  const isGroupErr = (err: unknown) => err instanceof GroupMemoryError;

  router.post("/groups/nominate", limiter.rateLimit(20, "group-nominate"), async (req, res) => {
    const parsed = groupNominateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide an inviteCode, curated bookId, and distilledArgument." });
      return;
    }
    const item = await workflow.nominate(parsed.data);
    res.status(201).json(item);
  });

  router.get("/groups/:bookId/queue", limiter.rateLimit(30, "group-queue"), async (req, res) => {
    const groupCode = readGroupCodeHeader(req);
    const bookId = readBookIdParam(req.params.bookId);
    const items = await workflow.queue(groupCode, bookId);
    res.json({ items });
  });

  router.post("/groups/:bookId/review", limiter.rateLimit(20, "group-review"), async (req, res) => {
    const parsed = groupReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide inviteCode, itemId, and decision (approved or rejected)." });
      return;
    }
    const bookId = readBookIdParam(req.params.bookId);
    const updated = await workflow.review(
      parsed.data.inviteCode,
      bookId,
      parsed.data.itemId,
      parsed.data.decision
    );
    res.status(updated.status === "pending" ? 202 : 200).json(updated);
  });

  router.get("/groups/:bookId/digest", limiter.rateLimit(15, "group-digest"), async (req, res) => {
    const groupCode = readGroupCodeHeader(req);
    const bookId = readBookIdParam(req.params.bookId);
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(bookId)) {
      throw new GroupMemoryError("Group memory is available only for curated library books, not uploaded PDFs.", 400);
    }
    const book = getBookById(bookId);
    if (!book) {
      res.status(404).json({ error: "Curated book not found." });
      return;
    }
    deriveGroupBankId(groupCode, bookId);
    await withRequestSignal(res, async (signal) => {
      try {
        const digest = await digestForRequest(
          config,
          workflow,
          book,
          [],
          signal,
          groupCode,
          resolveSarvamKey(res.locals.owner, config.sarvamApiKey),
          hasSessionSarvamKey(res.locals.owner)
        );
        if (!res.destroyed && !res.writableEnded && !signal.aborted) res.json(digest);
      } catch (error) {
        if (signal.aborted) return;
        rethrowOrSend502(error, res, "group-digest", "Unable to generate group digest.", isGroupErr, logMemoryError);
      }
    });
  });

  return router;
}
