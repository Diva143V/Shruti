import { createHash } from "node:crypto";
import { z } from "zod";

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

export const registerSchema = z.object({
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
