import { Router } from "express";
import type { AppConfig } from "../config.js";
import { GroupMemoryError, logMemoryError } from "../memory.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { rethrowOrSend502, withRequestSignal } from "../middleware/requestContext.js";
import { TranslateError, translateRequestSchema, translateText } from "../translate.js";
import { hasSessionSarvamKey, resolveSarvamKey } from "../userKeys.js";

export function createTranslateRouter(options: { config: AppConfig; limiter: RateLimiter }) {
  const router = Router();
  const { config, limiter } = options;

  router.post("/translate", limiter.rateLimitByIp(20, "translate"), async (req, res) => {
    const parsed = translateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      res.status(400).json({ error: firstIssue || "Provide valid text and translation settings." });
      return;
    }
    await withRequestSignal(res, async (signal) => {
      try {
        const result = await translateText(parsed.data, {
          sarvamMode: config.sarvamMode,
          apiKey: resolveSarvamKey(res.locals.owner, config.sarvamApiKey),
          signal,
          useSharedCache: !hasSessionSarvamKey(res.locals.owner),
        });
        if (!res.destroyed && !res.writableEnded && !signal.aborted) {
          res.json(result);
        }
      } catch (error) {
        if (signal.aborted || res.destroyed || res.writableEnded) return;
        if (error instanceof TranslateError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        rethrowOrSend502(
          error,
          res,
          "translate",
          "Unable to translate right now.",
          (err) => err instanceof GroupMemoryError,
          logMemoryError
        );
      }
    });
  });

  return router;
}
