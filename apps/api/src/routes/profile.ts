import { Router } from "express";
import {
  ACCESS_COOKIE,
  AuthError,
  changePasswordSchema,
  changeUsernameSchema,
  parseCookieValue,
  setAuthCookies,
  type AuthService,
} from "../auth.js";
import { books } from "../books.js";
import type { AppConfig } from "../config.js";
import type { JournalStore } from "../journalStore.js";
import { logMemoryError } from "../memory.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import type { ProgressStore } from "../progressStore.js";
import { listUploads } from "../uploads.js";

export function createProfileRouter(options: {
  config: AppConfig;
  authService?: AuthService;
  journalStore: JournalStore;
  progressStore: ProgressStore;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, authService, journalStore, progressStore, limiter } = options;
  const authEnabled = Boolean(authService?.enabled);

  router.get("/profile", async (_req, res) => {
    if (!authEnabled || !authService || !res.locals.user) {
      res.status(401).json({ error: "Please sign in to view your profile." });
      return;
    }
    const user = res.locals.user as { id: string; username: string };
    const [meta, uploads, journalEntries, progressRows] = await Promise.all([
      authService.getProfileMeta(user.id),
      listUploads(user.id),
      journalStore.list(user.id),
      progressStore.list ? progressStore.list(user.id) : Promise.resolve([]),
    ]);

    const byId = new Map<string, { title: string; author: string; source: "sample" | "upload" }>();
    for (const b of books) byId.set(b.id, { title: b.title, author: b.author, source: "sample" });
    for (const u of uploads) byId.set(u.id, { title: u.title, author: u.author, source: "upload" });

    const enriched = progressRows.map((row) => {
      const info = byId.get(row.bookId);
      return {
        bookId: row.bookId,
        title: info?.title ?? "Uploaded book",
        author: info?.author ?? "Unknown author",
        source: info?.source ?? ("upload" as const),
        currentPage: row.currentPage,
        totalPages: row.totalPages,
        completed: row.completed,
        updatedAt: row.updatedAt,
      };
    });

    const completedBooks = enriched.filter((item) => item.completed);
    const inProgressBooks = enriched.filter((item) => !item.completed && item.currentPage >= 1);
    const totalPagesRead = enriched.reduce((sum, item) => sum + item.currentPage, 0);

    res.json({
      user,
      memberSince: meta.createdAt,
      stats: {
        booksCompleted: completedBooks.length,
        booksInProgress: inProgressBooks.length,
        uploadedBooks: uploads.length,
        savedDebates: journalEntries.length,
        totalPagesRead,
      },
      completedBooks,
      inProgressBooks,
    });
  });

  router.patch("/profile/username", limiter.rateLimit(10, "profile-username"), async (req, res) => {
    if (!authEnabled || !authService || !res.locals.user) {
      res.status(401).json({ error: "Please sign in to continue." });
      return;
    }
    const parsed = changeUsernameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Enter a valid username." });
      return;
    }
    const accessToken = parseCookieValue(req.headers.cookie, ACCESS_COOKIE);
    try {
      const updated = await authService.changeUsername(
        res.locals.user as { id: string; username: string },
        parsed.data.username,
        accessToken
      );
      res.json({ user: updated });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      logMemoryError("profile-username", error);
      res.status(500).json({ error: "Could not update username right now." });
    }
  });

  router.post("/profile/password", limiter.rateLimit(10, "profile-password"), async (req, res) => {
    if (!authEnabled || !authService || !res.locals.user) {
      res.status(401).json({ error: "Please sign in to continue." });
      return;
    }
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Enter valid passwords." });
      return;
    }
    try {
      const result = await authService.changePassword(
        res.locals.user as { id: string; username: string },
        parsed.data.currentPassword,
        parsed.data.newPassword
      );
      setAuthCookies(res, result.tokens, config.isProduction || Boolean(req.secure));
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof AuthError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      logMemoryError("profile-password", error);
      res.status(500).json({ error: "Could not update password right now." });
    }
  });

  return router;
}
