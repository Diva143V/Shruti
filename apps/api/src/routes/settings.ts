import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { clearSarvamKey, getSarvamKeyStatus, setSarvamKey } from "../userKeys.js";

const sarvamKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(8)
    .max(256)
    .regex(/^[\x21-\x7E]+$/, "API key must contain printable ASCII characters with no spaces."),
});

export function createSettingsRouter(options: { config: AppConfig; limiter: RateLimiter }) {
  const router = Router();
  const { config, limiter } = options;

  router.get("/settings/sarvam-key", (_req, res) => {
    res.json(getSarvamKeyStatus(res.locals.owner, config.sarvamApiKey));
  });

  router.post("/settings/sarvam-key", limiter.rateLimitByIp(10, "sarvam-key"), (req, res) => {
    const parsed = sarvamKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid Sarvam API key (8–256 ASCII chars, no spaces)." });
      return;
    }
    res.json(setSarvamKey(res.locals.owner, parsed.data.apiKey));
  });

  router.delete("/settings/sarvam-key", limiter.rateLimitByIp(15, "sarvam-key-clear"), (_req, res) => {
    res.json(clearSarvamKey(res.locals.owner, config.sarvamApiKey));
  });

  return router;
}
