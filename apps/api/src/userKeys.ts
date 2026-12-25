import type { SarvamKeyStatus } from "@book-tale/shared";

const MAX_SESSION_KEYS = 500;
const sessionSarvamKeys = new Map<string, string>();

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-4)}`;
}

export function setSarvamKey(owner: string, rawKey: string): SarvamKeyStatus {
  const key = rawKey.trim();
  if (sessionSarvamKeys.has(owner)) {
    sessionSarvamKeys.delete(owner);
  } else if (sessionSarvamKeys.size >= MAX_SESSION_KEYS) {
    const oldest = sessionSarvamKeys.keys().next().value;
    if (oldest !== undefined) sessionSarvamKeys.delete(oldest);
  }
  sessionSarvamKeys.set(owner, key);
  return { configured: true, source: "session", masked: maskKey(key) };
}

export function clearSarvamKey(owner: string, envKey?: string): SarvamKeyStatus {
  sessionSarvamKeys.delete(owner);
  return getSarvamKeyStatus(owner, envKey);
}

export function resolveSarvamKey(owner: string, envKey?: string): string {
  const sessionKey = sessionSarvamKeys.get(owner);
  if (sessionKey) return sessionKey;
  return envKey?.trim() || "";
}

export function getSarvamKeyStatus(owner: string, envKey?: string): SarvamKeyStatus {
  const sessionKey = sessionSarvamKeys.get(owner);
  if (sessionKey) {
    return { configured: true, source: "session", masked: maskKey(sessionKey) };
  }
  const fallback = envKey?.trim();
  if (fallback) {
    return { configured: true, source: "env", masked: maskKey(fallback) };
  }
  return { configured: false, source: "none" };
}
