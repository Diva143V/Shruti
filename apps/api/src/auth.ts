export {
  ACCESS_COOKIE,
  AuthError,
  LEGACY_OWNER_COOKIE,
  REFRESH_COOKIE,
  USERNAME_RE,
  changePasswordSchema,
  changeUsernameSchema,
  loginSchema,
  normalizeUsername,
  registerSchema,
  usernameToSyntheticEmail,
  type AuthProvider,
  type AuthSessionResult,
  type AuthTokens,
} from "./auth/schemas.js";
export { clearAuthCookies, parseCookieValue, setAuthCookies } from "./auth/cookies.js";
export { createSupabaseAuthProvider } from "./auth/supabaseProvider.js";
export { createAuthService, type AuthService } from "./auth/service.js";
