import type express from "express";
import { ACCESS_COOKIE, REFRESH_COOKIE, type AuthTokens } from "./schemas.js";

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
