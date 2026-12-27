import { Router } from "express";
import { z } from "zod";
import { reflectReaderJourney } from "../memory.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { withRequestSignal } from "../middleware/requestContext.js";

const memoryRetainSchema = z.object({
  bookId: z.string().trim().min(1).max(160),
  bookTitle: z.string().trim().min(1).max(200),
  thesis: z.string().trim().min(1).max(1000),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .max(24),
  recapNote: z.string().trim().max(1000).optional(),
});

export function createMemoryRouter(options: {
  workflow: ReturnType<typeof createMemoryWorkflow>;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { workflow, limiter } = options;

  router.post("/memory/retain", limiter.rateLimit(20, "memory-retain"), async (req, res) => {
    const parsed = memoryRetainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide valid debate details to save to memory." });
      return;
    }
    const result = await workflow.save(res.locals.owner, parsed.data, req.get("Idempotency-Key"));
    res.status(202).json(result);
  });

  router.get("/memory/reflect", limiter.rateLimit(10, "memory-reflect"), async (_req, res) => {
    await withRequestSignal(res, async (signal) => {
      const result = await reflectReaderJourney(res.locals.owner, workflow.adapter, signal);
      if (!res.destroyed) res.json(result);
    });
  });

  router.delete("/memory", limiter.rateLimit(10, "memory-clear"), async (_req, res) => {
    await workflow.clear(res.locals.owner);
    res.json({ cleared: true });
  });

  return router;
}
