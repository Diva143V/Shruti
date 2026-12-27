import type express from "express";
import { Router } from "express";
import {
  ACCESS_COOKIE,
  AuthError,
  LEGACY_OWNER_COOKIE,
  clearAuthCookies,
  loginSchema,
  parseCookieValue,
  registerSchema,
  setAuthCookies,
  type AuthService,
} from "../auth.js";
import type { AppConfig } from "../config.js";
import { logMemoryError } from "../memory.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { clearSarvamKey } from "../userKeys.js";

function readResponseCookie(res: express.Response, name: string): string | null {
  const header = res.getHeader("Set-Cookie");
  const cookies = Array.isArray(header) ? header : typeof header === "string" ? [header] : [];
  for (const raw of cookies) {
    const first = String(raw).split(";")[0] ?? "";
    const eq = first.indexOf("=");
    if (eq > 0 && first.slice(0, eq).trim() === name) {
      const value = first.slice(eq + 1).trim();
      return value || null;
    }
  }
  return null;
}

export function createAuthRouter(options: {
  config: AppConfig;
  authService?: AuthService;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, authService, limiter } = options;
  const authEnabled = Boolean(authService?.enabled);

  router.get("/auth/me", async (req, res) => {
    if (!authEnabled || !authService) {
      res.json({ authenticated: false, user: null, authEnabled: false });
      return;
    }
    try {
      const user = await authService.resolveFromRequest(req, res);
      res.json({ authenticated: Boolean(user), user, authEnabled: true });
    } catch (error) {
      logMemoryError("auth-me", error);
      res.status(503).json({ error: "Authentication service is temporarily unavailable." });
    }
  });

  router.post("/auth/register", limiter.rateLimitByIp(10, "auth-register"), async (req, res) => {
    if (!authEnabled || !authService) {
      res.status(503).json({ error: "User accounts are not enabled on this server." });
      return;
    }
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid registration details." });
      return;
    }
    const legacyCookie = parseCookieValue(req.headers.cookie, LEGACY_OWNER_COOKIE);
    const anonymousOwner = legacyCookie && /^[a-f0-9]{64}$/.test(legacyCookie) ? legacyCookie : null;
    try {
      const result = await authService.register({
        username: parsed.data.username,
        password: parsed.data.password,
        claimExistingData: Boolean(parsed.data.claimExistingData),
        anonymousOwner,
      });
      const secure = config.isProduction || Boolean(req.secure);
      setAuthCookies(res, result.tokens, secure);
      // Always clear the legacy anonymous cookie after registration so a later user on this device cannot claim it.
      if (anonymousOwner) {
        res.clearCookie(LEGACY_OWNER_COOKIE, { httpOnly: true, sameSite: "strict", secure });
      }
      res.status(201).json({
        user: result.user,
        ...(result.claimed ? { claimed: result.claimed } : {}),
      });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      logMemoryError("auth-register", error);
      res.status(500).json({ error: "Could not create your account right now." });
    }
  });

  router.post("/auth/login", limiter.rateLimitByIp(15, "auth-login"), async (req, res) => {
    if (!authEnabled || !authService) {
      res.status(503).json({ error: "User accounts are not enabled on this server." });
      return;
    }
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Enter your username and password." });
      return;
    }
    try {
      const result = await authService.login(parsed.data.username, parsed.data.password);
      setAuthCookies(res, result.tokens, config.isProduction || Boolean(req.secure));
      res.json({ user: result.user });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      logMemoryError("auth-login", error);
      res.status(500).json({ error: "Could not sign in right now." });
    }
  });

  router.post("/auth/logout", async (req, res) => {
    let accessToken = parseCookieValue(req.headers.cookie, ACCESS_COOKIE);
    if (authService) {
      try {
        const user = await authService.resolveFromRequest(req, res);
        if (user) clearSarvamKey(user.id);
        accessToken = readResponseCookie(res, ACCESS_COOKIE) ?? accessToken;
      } catch {
        // Proceed with logout even if lookup fails.
      }
      if (accessToken) {
        await authService.logout(accessToken);
      }
    } else if (res.locals.owner) {
      clearSarvamKey(res.locals.owner);
    }
    clearAuthCookies(res, config.isProduction || Boolean(req.secure));
    res.json({ ok: true });
  });

  return router;
}
