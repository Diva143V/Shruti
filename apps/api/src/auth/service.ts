import { createHash } from "node:crypto";
import type express from "express";
import type { AuthUser } from "@book-tale/shared";
import type { ProfileStore } from "../profileStore.js";
import { parseCookieValue, setAuthCookies } from "./cookies.js";
import {
  ACCESS_COOKIE,
  AuthError,
  REFRESH_COOKIE,
  normalizeUsername,
  type AuthProvider,
  type AuthSessionResult,
  type AuthTokens,
} from "./schemas.js";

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
  }): Promise<{
    user: AuthUser;
    tokens: AuthTokens;
    claimed?: { uploadsMoved: number; journalMoved: number; progressMoved: number };
  }>;
  login(username: string, password: string): Promise<{ user: AuthUser; tokens: AuthTokens }>;
  logout(accessToken: string | null): Promise<void>;
  getProfileMeta(userId: string): Promise<{ createdAt: string | null }>;
  changeUsername(user: AuthUser, newUsername: string, accessToken?: string | null): Promise<AuthUser>;
  changePassword(
    user: AuthUser,
    currentPassword: string,
    newPassword: string
  ): Promise<{ user: AuthUser; tokens: AuthTokens }>;
  deleteAccount(userId: string): Promise<void>;
  resolveFromRequest(req: express.Request, res?: express.Response): Promise<AuthUser | null>;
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
        await provider.deleteUser?.(session.userId).catch(() => {});
        const pgCode = (err as { code?: string }).code;
        if (pgCode === "23505") {
          throw new AuthError("That username is already taken.", 409);
        }
        throw err;
      }

      let claimed:
        | { uploadsMoved: number; journalMoved: number; progressMoved: number }
        | undefined;
      if (claimExistingData && anonymousOwner && profiles.claimAnonymousData) {
        try {
          claimed = await profiles.claimAnonymousData(anonymousOwner, user.id);
        } catch (err) {
          console.warn(
            "Anonymous data claim failed during register:",
            err instanceof Error ? err.name : "Error"
          );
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
        await provider.updateUsername(currentUser.id, currentUser.username).catch(() => {});
        const pgCode = (err as { code?: string }).code;
        if (pgCode === "23505") {
          throw new AuthError("That username is already taken.", 409);
        }
        throw err;
      }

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

    async deleteAccount(userId) {
      await profiles.remove(userId);
      if (!provider.deleteUser) {
        throw new AuthError("Account deletion is temporarily unavailable.", 503);
      }
      await provider.deleteUser(userId);
      for (const [key, entry] of sessionCache) {
        if (entry.user.id === userId) sessionCache.delete(key);
      }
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
      const accessToken = parseCookieValue(cookieHeader, ACCESS_COOKIE);
      if (!accessToken) return null;
      const user = await resolveToken(accessToken);
      if (user) return user;
      evictCached(accessToken);
      return null;
    },
  };
}
