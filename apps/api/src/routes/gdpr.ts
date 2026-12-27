import { Router } from "express";
import { z } from "zod";
import { AuthError, clearAuthCookies } from "../auth.js";
import type { AppConfig } from "../config.js";
import { GroupMemoryError } from "../memory.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { deleteAccountData, exportAccountData, type GdprDependencies } from "../security/gdpr.js";

const deleteConfirmSchema = z.object({
  confirm: z.literal("DELETE_MY_ACCOUNT"),
});

export function createGdprRouter(options: {
  config: AppConfig;
  deps: GdprDependencies;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, deps, limiter } = options;

  router.get("/account/export", limiter.rateLimit(5, "account-export"), async (_req, res) => {
    const owner = res.locals.owner;
    const user = (res.locals.user as { id: string; username: string } | undefined) ?? null;
    const payload = await exportAccountData(owner, user, deps);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="shruti-account-export.json"');
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.json(payload);
  });

  router.delete("/account", limiter.rateLimit(3, "account-delete"), async (req, res) => {
    const parsed = deleteConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Account deletion requires confirmation body { "confirm": "DELETE_MY_ACCOUNT" }.',
      });
      return;
    }
    const owner = res.locals.owner;
    try {
      const summary = await deleteAccountData(owner, deps);
      clearAuthCookies(res, config.isProduction || Boolean(req.secure));
      res.json({ deleted: true, summary });
    } catch (error) {
      if (error instanceof GroupMemoryError || error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  return router;
}
