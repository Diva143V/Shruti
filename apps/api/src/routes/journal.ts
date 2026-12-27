import { Router } from "express";
import { z } from "zod";
import type { JournalStore } from "../journalStore.js";
import type { RateLimiter } from "../middleware/rateLimit.js";

const journalCitationSchema = z.object({
  messageIndex: z.number().int().min(0).max(23),
  status: z.enum(["grounded", "unverified_citations", "insufficient_evidence", "no_source_pdf"]).optional(),
  verifiedPages: z.array(z.number().int().min(1).max(5000)).max(12).optional(),
  verseLoci: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
});

const journalEntrySchema = z.object({
  id: z.string().trim().min(1).max(128),
  bookId: z.string().trim().min(1).max(160),
  bookTitle: z.string().trim().min(1).max(200),
  bookAuthor: z.string().trim().min(1).max(160),
  bookGenre: z.string().trim().min(1).max(100),
  thesis: z.string().trim().min(1).max(1000),
  savedAt: z.string().datetime(),
  updatedAt: z.string().datetime().optional(),
  mode: z.enum(["demo", "live"]),
  turnCount: z.number().int().min(1).max(24),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .min(1)
    .max(24),
  recapNote: z.string().trim().max(2000).optional(),
  citations: z.array(journalCitationSchema).max(24).optional(),
});

const journalNoteSchema = z.object({
  recapNote: z.string().trim().max(2000).optional(),
});

export function createJournalRouter(options: { journalStore: JournalStore; limiter: RateLimiter }) {
  const router = Router();
  const { journalStore, limiter } = options;

  router.get("/journal", async (_req, res) => {
    const entries = await journalStore.list(res.locals.owner);
    res.json({ entries, persistent: journalStore.persistent });
  });

  router.post("/journal", limiter.rateLimit(30, "journal-write"), async (req, res) => {
    if (!journalStore.persistent) {
      res.status(503).json({ error: "Database persistence is not configured." });
      return;
    }
    const parsed = journalEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid journal entry." });
      return;
    }
    const saved = await journalStore.upsert(res.locals.owner, parsed.data);
    res.status(201).json(saved);
  });

  router.patch("/journal/:id", limiter.rateLimit(30, "journal-write"), async (req, res) => {
    if (!journalStore.persistent) {
      res.status(503).json({ error: "Database persistence is not configured." });
      return;
    }
    const parsed = journalNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide a valid takeaway note." });
      return;
    }
    const id = Array.isArray(req.params.id) ? (req.params.id[0] ?? "") : req.params.id;
    const updated = await journalStore.updateNote(res.locals.owner, id, parsed.data.recapNote);
    if (!updated) {
      res.status(404).json({ error: "Journal entry not found." });
      return;
    }
    res.json(updated);
  });

  router.delete("/journal/:id", limiter.rateLimit(30, "journal-write"), async (req, res) => {
    if (!journalStore.persistent) {
      res.status(503).json({ error: "Database persistence is not configured." });
      return;
    }
    const id = Array.isArray(req.params.id) ? (req.params.id[0] ?? "") : req.params.id;
    const deleted = await journalStore.remove(res.locals.owner, id);
    if (!deleted) {
      res.status(404).json({ error: "Journal entry not found." });
      return;
    }
    res.json({ deleted: true, id });
  });

  return router;
}
