import { useEffect, useState } from "react";
import { BookOpen, Eye, EyeOff, Loader2, LogIn, UserPlus } from "lucide-react";
import type { AuthUser } from "@book-tale/shared";
import { loginUser, registerUser } from "../api";
import "./AuthPage.css";

const USERNAME_CLIENT_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function AuthPage({
  mode,
  onSwitchMode,
  onAuthenticated,
}: {
  mode: "login" | "register";
  onSwitchMode: (next: "login" | "register") => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [claimExisting, setClaimExisting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  useEffect(() => {
    void mode;
    setError("");
    setConfirmPassword("");
  }, [mode]);

  function switchMode(next: "login" | "register") {
    setError("");
    setConfirmPassword("");
    onSwitchMode(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    const normalized = username.trim().toLowerCase();
    if (!normalized) {
      setError("Enter your username.");
      return;
    }
    if (isRegister) {
      if (!USERNAME_CLIENT_RE.test(normalized)) {
        setError("Username must be 3–32 characters using letters, numbers, '.', '_' or '-'.");
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    } else if (!password) {
      setError("Enter your password.");
      return;
    }

    setBusy(true);
    try {
      const result = isRegister
        ? await registerUser(normalized, password, claimExisting)
        : await loginUser(normalized, password);
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete your request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-frame" aria-label={isRegister ? "Create account" : "Sign in"}>
        <aside className="auth-aside" aria-hidden="true">
          <div className="auth-aside-brand">
            <BookOpen size={28} strokeWidth={1.5} />
            <span>Shruti</span>
          </div>
          <div className="auth-aside-copy">
            <h2>Your own shelf.<br />Your own reading memory.</h2>
            <p>
              Upload PDFs, listen with distinct voices, save debate takeaways, and
              build a private reading history tied to your username.
            </p>
          </div>
          <div className="auth-aside-points">
            <span>33 curated classics, modern novels &amp; sacred texts</span>
            <span>Private PDF uploads per account</span>
            <span>Username &amp; password only — no email required</span>
          </div>
        </aside>

        <div className="auth-panel">
          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              type="button"
              role="tab"
              aria-selected={!isRegister}
              className={!isRegister ? "active" : ""}
              onClick={() => switchMode("login")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isRegister}
              className={isRegister ? "active" : ""}
              onClick={() => switchMode("register")}
            >
              Create account
            </button>
          </div>

          <header className="auth-heading">
            <h1>{isRegister ? "Create your reader account" : "Welcome back"}</h1>
            <p>
              {isRegister
                ? "Choose a username and password to start your private library."
                : "Sign in with your username and password to open your books and uploads."}
            </p>
          </header>

          <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <label className="auth-field" htmlFor="auth-username">
              <span>Username</span>
              <input
                id="auth-username"
                name="username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                placeholder="e.g. aarav_reads"
                value={username}
                disabled={busy}
                onChange={(e) => setUsername(e.target.value)}
              />
              {isRegister && (
                <small>3–32 characters: letters, numbers, dots, underscores, or hyphens.</small>
              )}
            </label>

            <label className="auth-field" htmlFor="auth-password">
              <span>Password</span>
              <div className="auth-password-wrap">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  maxLength={128}
                  placeholder={isRegister ? "At least 8 characters" : "Enter your password"}
                  value={password}
                  disabled={busy}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>

            {isRegister && (
              <>
                <label className="auth-field" htmlFor="auth-confirm-password">
                  <span>Confirm password</span>
                  <input
                    id="auth-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    maxLength={128}
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    disabled={busy}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </label>

                <label className="auth-check">
                  <input
                    type="checkbox"
                    checked={claimExisting}
                    disabled={busy}
                    onChange={(e) => setClaimExisting(e.target.checked)}
                  />
                  <span>Move any books &amp; notes already saved in this browser to my new account</span>
                </label>
              </>
            )}

            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="primary auth-submit" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 size={16} className="spin" />
                  {isRegister ? "Creating account…" : "Signing in…"}
                </>
              ) : isRegister ? (
                <>
                  <UserPlus size={16} /> Create account
                </>
              ) : (
                <>
                  <LogIn size={16} /> Sign in
                </>
              )}
            </button>
          </form>

          <p className="auth-switch-note">
            {isRegister ? "Already have an account? " : "New to Shruti? "}
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => switchMode(isRegister ? "login" : "register")}
            >
              {isRegister ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
