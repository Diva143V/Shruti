import { createHash } from "node:crypto";
import type express from "express";
import { z } from "zod";
import type { AuthUser } from "@book-tale/shared";
import type { AppConfig } from "./config.js";
import type { ProfileStore } from "./profileStore.js";

export const ACCESS_COOKIE = "shruti_at";
export const REFRESH_COOKIE = "shruti_rt";
export const LEGACY_OWNER_COOKIE = "book_tale_owner";

const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "auth",
  "booktale",
  "guest",
  "help",
  "login",
  "logout",
  "me",
  "moderator",
  "owner",
  "register",
  "root",
  "settings",
  "shruti",
  "support",
  "system",
  "user",
  "users",
]);

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .transform(normalizeUsername)
      .refine((v) => USERNAME_RE.test(v), {
        message: "Username must be 3–32 characters using letters, numbers, '.', '_' or '-'.",
      })
      .refine((v) => !RESERVED_USERNAMES.has(v), {
        message: "That username is reserved. Please pick another one.",
      }),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(128, "Password must be 128 characters or fewer."),
    claimExistingData: z.boolean().optional(),
  });

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "Enter your username.")
    .max(64)
    .transform(normalizeUsername),
  password: z.string().min(1, "Enter your password.").max(128),
});

export const changeUsernameSchema = z.object({
  username: z
    .string()
    .trim()
    .transform(normalizeUsername)
    .refine((v) => USERNAME_RE.test(v), {
      message: "Username must be 3–32 characters using letters, numbers, '.', '_' or '-'.",
    })
    .refine((v) => !RESERVED_USERNAMES.has(v), {
      message: "That username is reserved. Please pick another one.",
    }),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128, "New password must be 128 characters or fewer."),
});

export function usernameToSyntheticEmail(username: string): string {
  // Never exposed to users or emailed. Uses a deterministic per-username address for Supabase Auth.
  const digest = createHash("sha256").update(`shruti-user:${username}`).digest("hex").slice(0, 12);
  return `${username}.${digest}@users.shruti.app`;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthSessionResult {
  userId: string;
  tokens: AuthTokens;
}

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 401 | 409 | 429 | 502 | 503 = 400
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AuthProvider {
  register(username: string, password: string): Promise<AuthSessionResult>;
  login(username: string, password: string): Promise<AuthSessionResult>;
  getUser(accessToken: string): Promise<{ userId: string } | null>;
  refresh(refreshToken: string): Promise<AuthSessionResult | null>;
  logout(accessToken: string): Promise<void>;
  deleteUser?(userId: string): Promise<void>;
  updateUsername?(userId: string, username: string): Promise<void>;
  updatePassword?(userId: string, newPassword: string): Promise<void>;
}

function parseSessionPayload(data: Record<string, unknown>): AuthSessionResult | null {
  const accessToken = typeof data.access_token === "string" ? data.access_token : "";
  const refreshToken = typeof data.refresh_token === "string" ? data.refresh_token : "";
  const expiresIn =
    typeof data.expires_in === "number" && Number.isFinite(data.expires_in) ? data.expires_in : 3600;
  const userObj =
    data.user && typeof data.user === "object" ? (data.user as Record<string, unknown>) : null;
  const userId = userObj && typeof userObj.id === "string" ? userObj.id : "";
  if (!accessToken || !refreshToken || !userId) return null;
  return { userId, tokens: { accessToken, refreshToken, expiresIn } };
}

function safeUpstreamError(data: Record<string, unknown>, fallback: string): string {
  const raw =
    typeof data.msg === "string"
      ? data.msg
      : typeof data.error_description === "string"
        ? data.error_description
        : typeof data.message === "string"
          ? data.message
          : "";
  if (/already\s+(been\s+)?registered|already\s+exists/i.test(raw)) {
    return "That username is already taken.";
  }
  if (/invalid\s+login\s+credentials/i.test(raw)) {
    return "Invalid username or password.";
  }
  if (/rate\s+limit/i.test(raw)) {
    return "Too many signup attempts right now. Please try again shortly.";
  }
  return fallback;
}

export function createSupabaseAuthProvider(
  config: Pick<AppConfig, "supabaseUrl" | "supabasePublishableKey" | "supabaseSecretKey">,
  fetchImpl: typeof fetch = fetch
): AuthProvider {
  const baseUrl = config.supabaseUrl.replace(/\/+$/, "");
  const pubKey = config.supabasePublishableKey;
  const secretKey = config.supabaseSecretKey;

  const anonHeaders = (): Record<string, string> => ({
    apikey: pubKey,
    "Content-Type": "application/json",
  });

  const adminHeaders = (): Record<string, string> => ({
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  });

  async function signInWithEmail(email: string, password: string): Promise<AuthSessionResult> {
    const res = await fetchImpl(`${baseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: anonHeaders(),
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 429) throw new AuthError("Too many login attempts. Please wait.", 429);
      if (res.status >= 400 && res.status < 500) {
        throw new AuthError("Invalid username or password.", 401);
      }
      throw new AuthError("Authentication service is unavailable right now.", 502);
    }
    const parsed = parseSessionPayload(data);
    if (!parsed) throw new AuthError("Authentication service returned an invalid session.", 502);
    return parsed;
  }

  return {
    async register(username, password) {
      const email = usernameToSyntheticEmail(username);
      if (secretKey) {
        // Admin API creates a pre-confirmed user with zero email sending or rate limits.
        const res = await fetchImpl(`${baseUrl}/auth/v1/admin/users`, {
          method: "POST",
          headers: adminHeaders(),
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({
            email,
            password,
            email_confirm: true,
            user_metadata: { username },
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          const msg = safeUpstreamError(data, "Could not create account.");
          if (res.status === 422 || /already\s+(been\s+)?registered|already\s+exists|taken/i.test(msg)) {
            throw new AuthError("That username is already taken.", 409);
          }
          if (res.status === 429) throw new AuthError(msg, 429);
          throw new AuthError(msg, res.status >= 500 ? 502 : 400);
        }
        return signInWithEmail(email, password);
      }

      // Fallback when SUPABASE_SECRET_KEY is not configured (requires Confirm email = OFF in Supabase Dashboard).
      const res = await fetchImpl(`${baseUrl}/auth/v1/signup`, {
        method: "POST",
        headers: anonHeaders(),
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ email, password, data: { username } }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        const msg = safeUpstreamError(data, "Could not create account.");
        if (res.status === 422 || /taken/i.test(msg)) {
          throw new AuthError("That username is already taken.", 409);
        }
        if (res.status === 429) throw new AuthError(msg, 429);
        console.warn("Supabase signup unavailable without secret key:", res.status);
        throw new AuthError("Account registration is temporarily unavailable. Please try again shortly.", 503);
      }
      const parsed = parseSessionPayload(data);
      if (!parsed) {
        console.warn("Supabase signup returned no session (Confirm email is likely enabled).");
        throw new AuthError("Account registration is temporarily unavailable. Please try again shortly.", 503);
      }
      return parsed;
    },

    async login(username, password) {
      return signInWithEmail(usernameToSyntheticEmail(username), password);
    },

    async getUser(accessToken) {
      const res = await fetchImpl(`${baseUrl}/auth/v1/user`, {
        headers: { apikey: pubKey, Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return typeof data.id === "string" && data.id ? { userId: data.id } : null;
    },

    async refresh(refreshToken) {
      const res = await fetchImpl(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: anonHeaders(),
        signal: AbortSignal.timeout(8_000),
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) return null;
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return parseSessionPayload(data);
    },

    async logout(accessToken) {
      await fetchImpl(`${baseUrl}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: pubKey, Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(6_000),
      }).catch(() => {});
    },

    async deleteUser(userId) {
      if (!secretKey) return;
      await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        headers: adminHeaders(),
        signal: AbortSignal.timeout(8_000),
      }).catch(() => {});
    },

    async updateUsername(userId, username) {
      if (!secretKey) {
        throw new AuthError("Changing username is temporarily unavailable.", 503);
      }
      const res = await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "PUT",
        headers: adminHeaders(),
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          email: usernameToSyntheticEmail(username),
          email_confirm: true,
          user_metadata: { username },
        }),
      });
      if (!res.ok) {
        if (res.status === 422) throw new AuthError("That username is already taken.", 409);
        throw new AuthError("Could not update username right now.", 502);
      }
    },

    async updatePassword(userId, newPassword) {
      if (!secretKey) {
        throw new AuthError("Changing password is temporarily unavailable.", 503);
      }
      const res = await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "PUT",
        headers: adminHeaders(),
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ password: newPassword }),
      });
      if (!res.ok) {
        throw new AuthError("Could not update password right now.", 502);
      }
    },
  };
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function setAuthCookies(
  res: express.Response,
  tokens: AuthTokens,
  secure: boolean
): void {
  const accessMaxAgeMs = Math.max(60, Math.min(tokens.expiresIn, 86_400)) * 1000;
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/",
    maxAge: accessMaxAgeMs,
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/api",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: express.Response, secure: boolean): void {
  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, sameSite: "strict", secure, path: "/" });
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, sameSite: "strict", secure, path: "/api" });
}

interface CacheEntry {
  user: AuthUser;
  expiresAt: number;
}

export interface AuthService {
  readonly enabled: boolean;
  register(input: {
    username: string;
    password: string;
    claimExistingData?: boolean;
    anonymousOwner?: string | null;
  }): Promise<{ user: AuthUser; tokens: AuthTokens; claimed?: { uploadsMoved: number; journalMoved: number; progressMoved: number } }>;
  login(username: string, password: string): Promise<{ user: AuthUser; tokens: AuthTokens }>;
  logout(accessToken: string | null): Promise<void>;
  getProfileMeta(userId: string): Promise<{ createdAt: string | null }>;
  changeUsername(user: AuthUser, newUsername: string, accessToken?: string | null): Promise<AuthUser>;
  changePassword(user: AuthUser, currentPassword: string, newPassword: string): Promise<{ user: AuthUser; tokens: AuthTokens }>;
  resolveFromRequest(
    req: express.Request,
    res?: express.Response
  ): Promise<AuthUser | null>;
  resolveFromCookieHeader(cookieHeader: string | undefined): Promise<AuthUser | null>;
}

const SESSION_CACHE_TTL_MS = 30_000;
const SESSION_CACHE_MAX = 500;

function tokenCacheKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createAuthService(
  provider: AuthProvider,
  profiles: ProfileStore,
  options: { enabled: boolean; isProduction: boolean; sessionCacheTtlMs?: number }
): AuthService {
  const sessionCache = new Map<string, CacheEntry>();
  const inFlightRefresh = new Map<string, Promise<AuthSessionResult | null>>();
  const cacheTtlMs = options.sessionCacheTtlMs ?? SESSION_CACHE_TTL_MS;

  function getCached(token: string): AuthUser | null {
    const key = tokenCacheKey(token);
    const entry = sessionCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      sessionCache.delete(key);
      return null;
    }
    sessionCache.delete(key);
    sessionCache.set(key, entry);
    return entry.user;
  }

  function refreshSingleFlight(refreshToken: string): Promise<AuthSessionResult | null> {
    const key = tokenCacheKey(refreshToken);
    const existing = inFlightRefresh.get(key);
    if (existing) return existing;
    const pending = provider.refresh(refreshToken).finally(() => {
      inFlightRefresh.delete(key);
    });
    inFlightRefresh.set(key, pending);
    return pending;
  }

  function setCached(token: string, user: AuthUser): void {
    if (cacheTtlMs <= 0) return;
    const key = tokenCacheKey(token);
    if (sessionCache.size >= SESSION_CACHE_MAX) {
      const firstKey = sessionCache.keys().next().value;
      if (firstKey) sessionCache.delete(firstKey);
    }
    sessionCache.set(key, { user, expiresAt: Date.now() + cacheTtlMs });
  }

  function evictCached(token: string | null): void {
    if (!token) return;
    sessionCache.delete(tokenCacheKey(token));
  }

  async function resolveToken(accessToken: string): Promise<AuthUser | null> {
    const cached = getCached(accessToken);
    if (cached) return cached;
    const remote = await provider.getUser(accessToken);
    if (!remote) return null;
    const profile = await profiles.getByUserId(remote.userId);
    if (!profile) return null;
    setCached(accessToken, profile);
    return profile;
  }

  return {
    enabled: options.enabled,

    async register({ username, password, claimExistingData, anonymousOwner }) {
      const existing = await profiles.getByUsername(username);
      if (existing) throw new AuthError("That username is already taken.", 409);

      const session = await provider.register(username, password);
      let user: AuthUser;
      try {
        user = await profiles.create(session.userId, username);
      } catch (err) {
        await provider.deleteUser?.(session.userId);
        const pgCode = (err as { code?: string }).code;
        if (pgCode === "23505") {
          throw new AuthError("That username is already taken.", 409);
        }
        throw err;
      }

      let claimed: { uploadsMoved: number; journalMoved: number; progressMoved: number } | undefined;
      if (claimExistingData && anonymousOwner && profiles.claimAnonymousData) {
        try {
          claimed = await profiles.claimAnonymousData(anonymousOwner, user.id);
        } catch (err) {
          console.warn("Anonymous data claim failed during register:", err instanceof Error ? err.name : "Error");
        }
      }
      setCached(session.tokens.accessToken, user);
      return { user, tokens: session.tokens, claimed };
    },

    async login(username, password) {
      const session = await provider.login(username, password);
      const profile = await profiles.getByUserId(session.userId);
      if (!profile) {
        throw new AuthError("Invalid username or password.", 401);
      }
      setCached(session.tokens.accessToken, profile);
      return { user: profile, tokens: session.tokens };
    },

    async logout(accessToken) {
      evictCached(accessToken);
      if (accessToken) {
        await provider.logout(accessToken);
      }
    },

    async getProfileMeta(userId) {
      if (profiles.getProfile) {
        const rec = await profiles.getProfile(userId);
        return { createdAt: rec?.createdAt ?? null };
      }
      return { createdAt: null };
    },

    async changeUsername(currentUser, newUsername, accessToken) {
      const norm = normalizeUsername(newUsername);
      if (norm === currentUser.username) {
        throw new AuthError("That is already your username.", 400);
      }
      const taken = await profiles.getByUsername(norm);
      if (taken && taken.id !== currentUser.id) {
        throw new AuthError("That username is already taken.", 409);
      }
      if (!provider.updateUsername || !profiles.updateUsername) {
        throw new AuthError("Changing username is temporarily unavailable.", 503);
      }

      await provider.updateUsername(currentUser.id, norm);
      let updated: AuthUser;
      try {
        updated = await profiles.updateUsername(currentUser.id, norm);
      } catch (err) {
        // Roll back auth email so username and auth login never diverge.
        await provider.updateUsername(currentUser.id, currentUser.username).catch(() => {});
        const pgCode = (err as { code?: string }).code;
        if (pgCode === "23505") {
          throw new AuthError("That username is already taken.", 409);
        }
        throw err;
      }

      // Evict stale cached entries for this user and refresh current token if present.
      for (const [k, entry] of sessionCache) {
        if (entry.user.id === currentUser.id) sessionCache.delete(k);
      }
      if (accessToken) setCached(accessToken, updated);
      return updated;
    },

    async changePassword(currentUser, currentPassword, newPassword) {
      if (currentPassword === newPassword) {
        throw new AuthError("Choose a new password that differs from your current one.", 400);
      }
      if (!provider.updatePassword) {
        throw new AuthError("Changing password is temporarily unavailable.", 503);
      }
      // Verify current password first.
      try {
        await provider.login(currentUser.username, currentPassword);
      } catch (err) {
        if (err instanceof AuthError && err.status === 401) {
          throw new AuthError("Current password is incorrect.", 401);
        }
        throw err;
      }
      await provider.updatePassword(currentUser.id, newPassword);
      const refreshed = await provider.login(currentUser.username, newPassword);
      for (const [k, entry] of sessionCache) {
        if (entry.user.id === currentUser.id) sessionCache.delete(k);
      }
      setCached(refreshed.tokens.accessToken, currentUser);
      return { user: currentUser, tokens: refreshed.tokens };
    },

    async resolveFromRequest(req, res) {
      const accessToken = parseCookieValue(req.headers.cookie, ACCESS_COOKIE);
      if (accessToken) {
        const user = await resolveToken(accessToken);
        if (user) return user;
        evictCached(accessToken);
      }
      const refreshToken = parseCookieValue(req.headers.cookie, REFRESH_COOKIE);
      if (!refreshToken) return null;
      const refreshed = await refreshSingleFlight(refreshToken);
      if (!refreshed) return null;
      const profile = await profiles.getByUserId(refreshed.userId);
      if (!profile) return null;
      setCached(refreshed.tokens.accessToken, profile);
      if (res && !res.headersSent && !res.destroyed) {
        setAuthCookies(res, refreshed.tokens, options.isProduction || Boolean(req.secure));
      }
      return profile;
    },

    async resolveFromCookieHeader(cookieHeader) {
      // WebSocket upgrades cannot rotate HttpOnly cookies; accept only valid access tokens.
      const accessToken = parseCookieValue(cookieHeader, ACCESS_COOKIE);
      if (!accessToken) return null;
      const user = await resolveToken(accessToken);
      if (user) return user;
      evictCached(accessToken);
      return null;
    },
  };
}
