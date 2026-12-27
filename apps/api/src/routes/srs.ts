import { Router } from "express";
import { z } from "zod";
import type { JournalStore } from "../journalStore.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { buildObsidianExportZip } from "../srs/obsidianExport.js";
import type { FlashcardRatingInput, FlashcardService } from "../srs/service.js";

const createFlashcardSchema = z.object({
  bookId: z.string().trim().min(1).max(120),
  front: z.string().trim().min(1).max(1000),
  back: z.string().trim().min(1).max(2000),
  sourcePage: z.number().int().min(1).max(10_000).optional(),
});

const reviewFlashcardSchema = z.object({
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});

export function createSrsRouter(options: {
  flashcardService: FlashcardService;
  journalStore: JournalStore;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { flashcardService, journalStore, limiter } = options;

  router.get("/flashcards", async (req, res) => {
    const bookId = typeof req.query.bookId === "string" ? req.query.bookId.trim() : undefined;
    const dueOnly = req.query.dueOnly === "1" || req.query.dueOnly === "true";
    const cards = await flashcardService.list(res.locals.owner, {
      bookId: bookId || undefined,
      dueOnly,
    });
    res.json({ flashcards: cards, persistent: flashcardService.persistent });
  });

  router.post("/flashcards", limiter.rateLimit(60, "flashcards-create"), async (req, res) => {
    const parsed = createFlashcardSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid flashcard input." });
      return;
    }
    const created = await flashcardService.create(res.locals.owner, parsed.data);
    res.status(201).json({ flashcard: created });
  });

  router.post(
    "/flashcards/:id/review",
    limiter.rateLimit(120, "flashcards-review"),
    async (req, res) => {
      const parsed = reviewFlashcardSchema.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: "Rating must be 1 (Again), 2 (Hard), 3 (Good), or 4 (Easy)." });
        return;
      }
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const updated = await flashcardService.review(
        res.locals.owner,
        id ?? "",
        parsed.data.rating as FlashcardRatingInput
      );
      if (!updated) {
        res.status(404).json({ error: "Flashcard not found." });
        return;
      }
      res.json({ flashcard: updated });
    }
  );

  router.delete("/flashcards/:id", limiter.rateLimit(60, "flashcards-delete"), async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const deleted = await flashcardService.remove(res.locals.owner, id ?? "");
    if (!deleted) {
      res.status(404).json({ error: "Flashcard not found." });
      return;
    }
    res.json({ deleted: true, id });
  });

  router.get("/export/obsidian", limiter.rateLimit(10, "obsidian-export"), async (_req, res) => {
    const owner = res.locals.owner;
    const [journalEntries, flashcards] = await Promise.all([
      journalStore.list(owner),
      flashcardService.list(owner),
    ]);
    const zipBytes = await buildObsidianExportZip({ journalEntries, flashcards });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="shruti-obsidian-vault.zip"');
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.send(Buffer.from(zipBytes));
  });

  return router;
}
