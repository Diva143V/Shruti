import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookCheck,
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Loader2,
  LogOut,
  MessageSquare,
  Sparkles,
  UserPen,
} from "lucide-react";
import type { AuthUser, Book, ProfileBookProgressItem, ProfileStatsResponse, SarvamKeyStatus } from "@book-tale/shared";
import {
  clearSarvamKey,
  getProfileStats,
  getSarvamKeyStatus,
  saveSarvamKey,
  updateProfilePassword,
  updateProfileUsername,
} from "../api";
import { BookCover } from "./BookCover";
import { PronunciationGlossaryEditor } from "./PronunciationGlossaryEditor";
import { ThemeSwitcher } from "./ThemeSwitcher";
import "./ProfilePage.css";

const USERNAME_CLIENT_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function readingPath(item: ProfileBookProgressItem): string {
  return `#/story/${encodeURIComponent(item.bookId)}`;
}

export function ProfilePage({
  user,
  books,
  onUserUpdated,
  onLogout,
  signingOut,
}: {
  user: AuthUser;
  books: Book[];
  onUserUpdated: (next: AuthUser) => void;
  onLogout: () => void;
  signingOut: boolean;
}) {
  const [profile, setProfile] = useState<ProfileStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Change username form
  const [newUsername, setNewUsername] = useState(user.username);
  const [userBusy, setUserBusy] = useState(false);
  const [userErr, setUserErr] = useState("");
  const [userOk, setUserOk] = useState("");

  // Change password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passBusy, setPassBusy] = useState(false);
  const [passErr, setPassErr] = useState("");
  const [passOk, setPassOk] = useState("");

  // BYOK Sarvam API key form (session-only in server memory)
  const [keyStatus, setKeyStatus] = useState<SarvamKeyStatus | null>(null);
  const [keyDraft, setKeyDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyStatusError, setKeyStatusError] = useState(false);
  const [keyErr, setKeyErr] = useState("");
  const [keyOk, setKeyOk] = useState("");

  useEffect(() => {
    setNewUsername(user.username);
  }, [user.username]);

  useEffect(() => {
    const abort = new AbortController();
    setKeyStatusError(false);
    void getSarvamKeyStatus(abort.signal)
      .then((status) => {
        if (!abort.signal.aborted) {
          setKeyStatus(status);
          setKeyStatusError(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setKeyStatusError(true);
      });
    return () => abort.abort();
  }, [user.id]);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setLoadError("");
    void getProfileStats(abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) setProfile(data);
      })
      .catch((err) => {
        if (!abort.signal.aborted) {
          setLoadError(err instanceof Error ? err.message : "Could not load your profile.");
        }
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [user.id]);

  async function handleUsernameSubmit(event: React.FormEvent) {
    event.preventDefault();
    setUserErr("");
    setUserOk("");
    const normalized = newUsername.trim().toLowerCase();
    if (!USERNAME_CLIENT_RE.test(normalized)) {
      setUserErr("Username must be 3–32 characters using letters, numbers, '.', '_' or '-'.");
      return;
    }
    if (normalized === user.username) {
      setUserErr("That is already your current username.");
      return;
    }
    setUserBusy(true);
    try {
      const res = await updateProfileUsername(normalized);
      onUserUpdated(res.user);
      setProfile((prev) => (prev ? { ...prev, user: res.user } : prev));
      setUserOk(`Username updated to @${res.user.username}.`);
    } catch (err) {
      setUserErr(err instanceof Error ? err.message : "Could not update username.");
    } finally {
      setUserBusy(false);
    }
  }

  async function handlePasswordSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPassErr("");
    setPassOk("");
    if (!currentPassword) {
      setPassErr("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPassErr("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassErr("New passwords do not match.");
      return;
    }
    setPassBusy(true);
    try {
      await updateProfilePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPassOk("Password updated successfully.");
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setPassBusy(false);
    }
  }

  async function handleSaveKey(event: React.FormEvent) {
    event.preventDefault();
    setKeyErr("");
    setKeyOk("");
    const trimmed = keyDraft.trim();
    if (!trimmed) {
      setKeyErr("Paste your Sarvam API key first.");
      return;
    }
    setKeyBusy(true);
    try {
      const next = await saveSarvamKey(trimmed);
      setKeyStatus(next);
      setKeyDraft("");
      setKeyOk(`Saved for this session (${next.masked ?? "active"}).`);
    } catch (err) {
      setKeyErr(err instanceof Error ? err.message : "Could not save Sarvam API key.");
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleClearKey() {
    setKeyErr("");
    setKeyOk("");
    setKeyBusy(true);
    try {
      const next = await clearSarvamKey();
      setKeyStatus(next);
      setKeyOk("Cleared your session Sarvam API key.");
    } catch (err) {
      setKeyErr(err instanceof Error ? err.message : "Could not clear Sarvam API key.");
    } finally {
      setKeyBusy(false);
    }
  }

  const initial = (user.username[0] || "R").toUpperCase();
  const stats = profile?.stats;
  const memberSince = formatDate(profile?.memberSince ?? null);
  const reading = [...(profile?.inProgressBooks ?? [])].sort(
    (first, second) => Date.parse(second.updatedAt) - Date.parse(first.updatedAt),
  );
  const [latest, ...otherReading] = reading;
  const latestBook = books.find((book) => book.id === latest?.bookId);

  return (
    <main className="profile-page">
      <section className="profile-hero">
        <div className="profile-hero-left">
          <div className="profile-avatar-lg" aria-hidden="true">
            {initial}
          </div>
          <div>
            <h1>@{user.username}</h1>
            {memberSince && (
              <p className="profile-member-since">
                <Calendar size={14} aria-hidden="true" />
                Reader since {memberSince}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          className="outline profile-signout-btn"
          disabled={signingOut}
          onClick={onLogout}
        >
          <LogOut size={15} />
          <span>Sign out</span>
        </button>
      </section>

      {loading ? (
        <div className="profile-loading" role="status">
          <Loader2 size={20} className="spin" /> Loading your reading stats…
        </div>
      ) : loadError ? (
        <p className="profile-error" role="alert">
          {loadError}
        </p>
      ) : (
        <>
          <section className="profile-resume" aria-labelledby="profile-resume-heading">
            <div className="profile-resume-cover" aria-hidden="true">
              {latestBook ? <BookCover key={latestBook.id} book={latestBook} compact /> : <BookOpen size={30} />}
            </div>
            <div className="profile-resume-copy">
              <h2 id="profile-resume-heading">{latest ? "Continue reading" : "Start a book"}</h2>
              {latest ? (
                <>
                  <p className="profile-resume-title">{latest.title}</p>
                  <p className="profile-resume-meta">{latest.author} · Page {latest.currentPage} of {latest.totalPages}</p>
                  <progress
                    max={Math.max(1, latest.totalPages)}
                    value={latest.currentPage}
                    aria-label={`Reading progress for ${latest.title}`}
                  />
                </>
              ) : (
                <p className="profile-resume-meta">Your unfinished books will appear here.</p>
              )}
            </div>
            <a className="primary profile-resume-action" href={latest ? readingPath(latest) : "#/library"}>
              {latest ? "Resume book" : "Browse library"} <ArrowRight size={16} aria-hidden="true" />
            </a>
          </section>

          <section className="profile-stats-grid" aria-label="Reading statistics">
            <article className="profile-stat-card">
              <BookCheck size={19} className="stat-icon completed" aria-hidden="true" />
              <strong>{stats?.booksCompleted ?? 0}</strong>
              <span>Completed</span>
            </article>
            <article className="profile-stat-card">
              <BookOpen size={19} className="stat-icon progress" aria-hidden="true" />
              <strong>{stats?.booksInProgress ?? 0}</strong>
              <span>In progress</span>
            </article>
            <article className="profile-stat-card">
              <FileUp size={19} className="stat-icon uploads" aria-hidden="true" />
              <strong>{stats?.uploadedBooks ?? 0}</strong>
              <span>Uploaded PDFs</span>
            </article>
            <article className="profile-stat-card">
              <MessageSquare size={19} className="stat-icon debates" aria-hidden="true" />
              <strong>{stats?.savedDebates ?? 0}</strong>
              <span>Saved debates</span>
            </article>
            <article className="profile-stat-card">
              <CheckCircle2 size={19} className="stat-icon pages" aria-hidden="true" />
              <strong>{stats?.totalPagesRead ?? 0}</strong>
              <span>Pages read</span>
            </article>
          </section>

          <section className="profile-shelf-grid" aria-label="Reading activity">
            {otherReading.length > 0 && (
              <article className="profile-card">
                <h2>Other books in progress</h2>
                <ul className="profile-book-list">
                  {otherReading.map((item) => {
                    const pct = Math.min(
                      100,
                      Math.round((item.currentPage / Math.max(1, item.totalPages)) * 100)
                    );
                    return (
                      <li key={item.bookId} className="profile-book-row">
                        <div className="profile-book-copy">
                          <strong>{item.title}</strong>
                          <small>
                            {item.author} · Page {item.currentPage} / {item.totalPages} ({pct}%)
                          </small>
                          <div className="profile-progress-track" aria-hidden="true">
                            <div className="profile-progress-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <a
                          className="outline btn-sm"
                          href={readingPath(item)}
                        >
                          Continue <ArrowRight size={13} />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </article>
            )}

            <article className="profile-card">
              <h2>Completed books</h2>
              {profile && profile.completedBooks.length > 0 ? (
                <ul className="profile-book-list">
                  {profile.completedBooks.map((item) => (
                    <li key={item.bookId} className="profile-book-row">
                      <div className="profile-book-copy">
                        <strong>{item.title}</strong>
                        <small>
                          {item.author} · Finished ({item.totalPages}{" "}
                          {item.totalPages === 1 ? "page" : "pages"})
                        </small>
                      </div>
                      <a
                        className="outline btn-sm"
                        href={`#/debate/${encodeURIComponent(item.bookId)}`}
                      >
                        Debate <ArrowRight size={13} />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="profile-empty">
                  Finish a book to see it recorded here and ready for debate.
                </p>
              )}
            </article>
          </section>
        </>
      )}

      <section className="profile-card profile-byok-card" aria-label="Sarvam API key">
        <div className="profile-byok-head">
          <div>
            <h2>
              <Sparkles size={17} aria-hidden="true" /> Voice and translation
            </h2>
            <p className="profile-card-lead">
              Use your Sarvam API key for narration, translation, and voice debates.
              Your key is cleared when you sign out.
            </p>
          </div>
          <span
            className={`pill pill-sm ${keyStatus?.configured ? "pill-live" : "pill-muted"}`}
          >
            {keyStatus?.source === "session"
              ? `Active (${keyStatus.masked ?? "session"})`
              : keyStatus?.source === "env"
                ? "Server key active"
                : keyStatusError
                  ? "Unable to verify"
                  : "Not configured"}
          </span>
        </div>

        <form className="profile-byok-form" onSubmit={(e) => void handleSaveKey(e)} noValidate>
          <div className="auth-password-wrap profile-byok-input">
            <input
              id="profile-sarvam-key"
              type={showKey ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste your Sarvam API key (sk_…)"
              aria-label="Sarvam API key"
              value={keyDraft}
              disabled={keyBusy}
              onChange={(e) => setKeyDraft(e.target.value)}
            />
            <button
              type="button"
              className="auth-eye-btn"
              aria-label={showKey ? "Hide API key" : "Show API key"}
              onClick={() => setShowKey((v) => !v)}
            >
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <div className="profile-byok-actions">
            <button type="submit" className="primary btn-sm" disabled={keyBusy || !keyDraft.trim()}>
              {keyBusy ? (
                <>
                  <Loader2 size={14} className="spin" /> Saving…
                </>
              ) : (
                "Save key"
              )}
            </button>
            {keyStatus?.source === "session" && (
              <button
                type="button"
                className="outline btn-sm"
                disabled={keyBusy}
                onClick={() => void handleClearKey()}
              >
                Clear key
              </button>
            )}
            <a
              className="profile-byok-link"
              href="https://dashboard.sarvam.ai"
              target="_blank"
              rel="noopener noreferrer"
            >
              Get a free key <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        </form>

        {keyErr && (
          <p className="profile-error" role="alert">
            {keyErr}
          </p>
        )}
        {keyOk && (
          <p className="profile-ok" role="status">
            {keyOk}
          </p>
        )}
      </section>

      <section className="profile-settings-grid" aria-label="Account settings">
        <article className="profile-card">
          <h2>
            <UserPen size={17} aria-hidden="true" /> Change username
          </h2>
          <p className="profile-card-lead">
            Your uploads, reading progress, saved debates, and memory stay intact.
          </p>
          <form className="profile-form" onSubmit={(e) => void handleUsernameSubmit(e)} noValidate>
            <label className="auth-field" htmlFor="profile-username-input">
              <span>New username</span>
              <input
                id="profile-username-input"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                value={newUsername}
                disabled={userBusy}
                onChange={(e) => setNewUsername(e.target.value)}
              />
              <small>3–32 characters: letters, numbers, dots, underscores, or hyphens.</small>
            </label>
            {userErr && (
              <p className="profile-error" role="alert">
                {userErr}
              </p>
            )}
            {userOk && (
              <p className="profile-ok" role="status">
                {userOk}
              </p>
            )}
            <button type="submit" className="primary btn-sm" disabled={userBusy}>
              {userBusy ? (
                <>
                  <Loader2 size={14} className="spin" /> Saving…
                </>
              ) : (
                "Save username"
              )}
            </button>
          </form>
        </article>

        <article className="profile-card">
          <h2>
            <KeyRound size={17} aria-hidden="true" /> Change password
          </h2>
          <p className="profile-card-lead">
            Verify your current password to set a new one. No email required.
          </p>
          <form className="profile-form" onSubmit={(e) => void handlePasswordSubmit(e)} noValidate>
            <label className="auth-field" htmlFor="profile-current-password">
              <span>Current password</span>
              <div className="auth-password-wrap">
                <input
                  id="profile-current-password"
                  type={showPasswords ? "text" : "password"}
                  autoComplete="current-password"
                  maxLength={128}
                  value={currentPassword}
                  disabled={passBusy}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                  onClick={() => setShowPasswords((v) => !v)}
                >
                  {showPasswords ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            <label className="auth-field" htmlFor="profile-new-password">
              <span>New password</span>
              <input
                id="profile-new-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                maxLength={128}
                placeholder="At least 8 characters"
                value={newPassword}
                disabled={passBusy}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label className="auth-field" htmlFor="profile-confirm-password">
              <span>Confirm new password</span>
              <input
                id="profile-confirm-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                maxLength={128}
                value={confirmPassword}
                disabled={passBusy}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </label>
            {passErr && (
              <p className="profile-error" role="alert">
                {passErr}
              </p>
            )}
            {passOk && (
              <p className="profile-ok" role="status">
                {passOk}
              </p>
            )}
            <button type="submit" className="primary btn-sm" disabled={passBusy}>
              {passBusy ? (
                <>
                  <Loader2 size={14} className="spin" /> Updating…
                </>
              ) : (
                "Update password"
              )}
            </button>
          </form>
        </article>
      </section>

      <section className="profile-section" aria-label="Reading preferences">
        <article className="profile-card">
          <h2>Reading Theme</h2>
          <ThemeSwitcher />
          <PronunciationGlossaryEditor />
        </article>
      </section>
    </main>
  );
}
