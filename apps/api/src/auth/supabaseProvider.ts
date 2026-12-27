import type { AppConfig } from "../config.js";
import {
  AuthError,
  usernameToSyntheticEmail,
  type AuthProvider,
  type AuthSessionResult,
} from "./schemas.js";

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
          if (
            res.status === 422 ||
            /already\s+(been\s+)?registered|already\s+exists|taken/i.test(msg)
          ) {
            throw new AuthError("That username is already taken.", 409);
          }
          if (res.status === 429) throw new AuthError(msg, 429);
          throw new AuthError(msg, res.status >= 500 ? 502 : 400);
        }
        return signInWithEmail(email, password);
      }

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
        throw new AuthError(
          "Account registration is temporarily unavailable. Please try again shortly.",
          503
        );
      }
      const parsed = parseSessionPayload(data);
      if (!parsed) {
        console.warn("Supabase signup returned no session (Confirm email is likely enabled).");
        throw new AuthError(
          "Account registration is temporarily unavailable. Please try again shortly.",
          503
        );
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
      if (!secretKey) {
        throw new AuthError("Account deletion is temporarily unavailable.", 503);
      }
      const res = await fetchImpl(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        headers: adminHeaders(),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok && res.status !== 404) {
        throw new AuthError("Unable to delete the sign-in account.", 502);
      }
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
