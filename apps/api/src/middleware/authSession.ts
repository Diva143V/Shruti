import { randomBytes } from "node:crypto";
import type express from "express";
import { type AuthService, LEGACY_OWNER_COOKIE, parseCookieValue } from "../auth.js";
import { logMemoryError } from "../memory.js";

const PUBLIC_API_PATHS = new Set([
  "/health",
  "/health/ready",
  "/openapi.json",
  "/metrics",
  "/catalog",
  "/voice/options",
  "/auth/me",
  "/auth/login",
  "/auth/register",
  "/auth/logout",
]);

export function createSessionMiddleware(authService?: AuthService): express.RequestHandler {
  const authEnabled = Boolean(authService?.enabled);

  return (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!authEnabled) {
      const existing = parseCookieValue(req.headers.cookie, LEGACY_OWNER_COOKIE);
      const valid = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : null;
      res.locals.owner = valid || randomBytes(32).toString("hex");
      if (!valid) {
        res.cookie(LEGACY_OWNER_COOKIE, res.locals.owner, {
          httpOnly: true,
          sameSite: "strict",
          secure: req.secure,
          maxAge: 365 * 24 * 60 * 60 * 1000,
        });
      }
      next();
      return;
    }

    if (PUBLIC_API_PATHS.has(req.path.toLowerCase())) {
      next();
      return;
    }

    void authService!
      .resolveFromRequest(req, res)
      .then((user) => {
        if (!user) {
          res.status(401).json({ error: "Please sign in to continue." });
          return;
        }
        res.locals.owner = user.id;
        res.locals.user = user;
        next();
      })
      .catch((error) => {
        logMemoryError("auth-session", error);
        res.status(503).json({ error: "Authentication service is temporarily unavailable." });
      });
  };
}
