import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookCheck,
  BookOpen,
  Calendar,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Loader2,
  LogOut,
  MessageSquare,
  UserPen,
} from "lucide-react";
import type { AuthUser, ProfileStatsResponse } from "@book-tale/shared";
import {
  getProfileStats,
  updateProfilePassword,
  updateProfileUsername,
} from "../api";
import "./ProfilePage.css";

const USERNAME_CLIENT_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

function formatDate(iso: string | null): string {
  if (!iso) return "Today";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Today";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function ProfilePage({
  user,
  onUserUpdated,
  onLogout,
  signingOut,
}: {
  user: AuthUser;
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

  useEffect(() => {
    setNewUsername(user.username);
  }, [user.username]);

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

  const initial = (user.username[0] || "R").toUpperCase();
  const stats = profile?.stats;

  return (
    <main className="profile-page">
      <section className="profile-hero">
        <div className="profile-hero-left">
          <div className="profile-avatar-lg" aria-hidden="true">
            {initial}
          </div>
          <div>
            <h1>@{user.username}</h1>
            <p className="profile-member-since">
              <Calendar size={14} aria-hidden="true" />
              Reader since {formatDate(profile?.memberSince ?? null)}
            </p>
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
            <article className="profile-card">
              <h2>Currently reading</h2>
              {profile && profile.inProgressBooks.length > 0 ? (
                <ul className="profile-book-list">
                  {profile.inProgressBooks.map((item) => {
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
                          href={`#/${item.source === "upload" ? "story" : "read"}/${encodeURIComponent(item.bookId)}`}
                        >
                          Continue <ArrowRight size={13} />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="profile-empty">
                  No books in progress yet. <a href="#/library">Open your library</a> to start reading.
                </p>
              )}
            </article>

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
    </main>
  );
}
