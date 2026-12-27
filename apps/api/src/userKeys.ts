import type { SarvamKeyStatus } from "@book-tale/shared";
import { createKeyVault } from "./security/keyVault.js";

const MAX_SESSION_KEYS = 500;
const SESSION_KEY_TTL_MS = 24 * 60 * 60_000;

interface StoredSessionKey {
  envelope: string;
  masked: string;
  expiresAt: number;
}

const vault = createKeyVault();
const sessionSarvamKeys = new Map<string, StoredSessionKey>();

function pruneExpiredKeys(now = Date.now()): void {
  for (const [owner, entry] of sessionSarvamKeys) {
    if (entry.expiresAt <= now) {
      sessionSarvamKeys.delete(owner);
    }
  }
}

function readActiveEntry(owner: string, now = Date.now()): StoredSessionKey | null {
  const entry = sessionSarvamKeys.get(owner);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    sessionSarvamKeys.delete(owner);
    return null;
  }
  // Refresh LRU order and extend sliding TTL for active users.
  sessionSarvamKeys.delete(owner);
  const refreshed: StoredSessionKey = {
    envelope: entry.envelope,
    masked: entry.masked,
    expiresAt: now + SESSION_KEY_TTL_MS,
  };
  sessionSarvamKeys.set(owner, refreshed);
  return refreshed;
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length < 16) return "••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-4)}`;
}

export function isKeyVaultEphemeral(): boolean {
  return vault.ephemeral;
}

export function hasSessionSarvamKey(owner: string): boolean {
  const entry = sessionSarvamKeys.get(owner);
  if (!entry) return false;
  if (entry.expiresAt <= Date.now()) {
    sessionSarvamKeys.delete(owner);
    return false;
  }
  return true;
}

export function setSarvamKey(owner: string, rawKey: string): SarvamKeyStatus {
  const now = Date.now();
  pruneExpiredKeys(now);
  const key = rawKey.trim();
  const masked = maskKey(key);
  const envelope = vault.encrypt(key);
  if (sessionSarvamKeys.has(owner)) {
    sessionSarvamKeys.delete(owner);
  } else if (sessionSarvamKeys.size >= MAX_SESSION_KEYS) {
    const oldest = sessionSarvamKeys.keys().next().value;
    if (oldest !== undefined) sessionSarvamKeys.delete(oldest);
  }
  sessionSarvamKeys.set(owner, { envelope, masked, expiresAt: now + SESSION_KEY_TTL_MS });
  return { configured: true, source: "session", masked };
}

export function clearSarvamKey(owner: string, envKey?: string): SarvamKeyStatus {
  sessionSarvamKeys.delete(owner);
  return getSarvamKeyStatus(owner, envKey);
}

export function resolveSarvamKey(owner: string, envKey?: string): string {
  const entry = readActiveEntry(owner);
  if (entry) {
    try {
      return vault.decrypt(entry.envelope);
    } catch {
      sessionSarvamKeys.delete(owner);
    }
  }
  return envKey?.trim() || "";
}

export function getSarvamKeyStatus(owner: string, envKey?: string): SarvamKeyStatus {
  const entry = readActiveEntry(owner);
  if (entry) {
    return { configured: true, source: "session", masked: entry.masked };
  }
  const fallback = envKey?.trim();
  if (fallback) {
    // Do not expose server .env key prefix/suffix to unauthenticated visitors.
    return { configured: true, source: "env" };
  }
  return { configured: false, source: "none" };
}
