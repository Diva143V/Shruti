import express from "express";
import { fileURLToPath } from "node:url";
import type { AuthService } from "./auth.js";
import type { AppConfig } from "./config.js";
import { createNoopJournalStore, type JournalStore } from "./journalStore.js";
import type { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createSessionMiddleware } from "./middleware/authSession.js";
import { apiErrorHandler } from "./middleware/errorHandler.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { createRequestContextMiddleware } from "./middleware/requestContext.js";
import { createSecurityMiddleware } from "./middleware/security.js";
import { createHttpLoggerMiddleware } from "./observability/logger.js";
import { createNoopProgressStore, type ProgressStore } from "./progressStore.js";
import { createAuthRouter } from "./routes/auth.js";
import { createBooksRouter } from "./routes/books.js";
import { createDebateRouter } from "./routes/debate.js";
import { createGdprRouter } from "./routes/gdpr.js";
import { createGroupsRouter } from "./routes/groups.js";
import { createHealthRouter } from "./routes/health.js";
import { createJournalRouter } from "./routes/journal.js";
import { createMemoryRouter } from "./routes/memory.js";
import { createProfileRouter } from "./routes/profile.js";
import { createSearchRouter } from "./routes/search.js";
import { createSettingsRouter } from "./routes/settings.js";
import { createSrsRouter } from "./routes/srs.js";
import { createTranslateRouter } from "./routes/translate.js";
import { createVoiceRouter } from "./routes/voice.js";
import { createFlashcardService, type FlashcardService } from "./srs/service.js";

export interface CreateAppOptions {
  voiceReady?: boolean;
  journalStore?: JournalStore;
  progressStore?: ProgressStore;
  flashcardService?: FlashcardService;
  dbReady?: boolean;
  pingDb?: () => Promise<void>;
  authService?: AuthService;
}

export function createApp(
  config: AppConfig,
  workflow: ReturnType<typeof createMemoryWorkflow>,
  options: CreateAppOptions = {}
) {
  const voiceReady = Boolean(options.voiceReady);
  const journalStore = options.journalStore ?? createNoopJournalStore();
  const progressStore = options.progressStore ?? createNoopProgressStore();
  const flashcardService = options.flashcardService ?? createFlashcardService();
  const dbReady = Boolean(options.dbReady);
  const authService = options.authService;
  const authEnabled = Boolean(authService?.enabled);
  const limiter = createRateLimiter({ authEnabled });

  const app = express();
  if (config.trustProxy) {
    app.set("trust proxy", 1);
  }

  app.use(createSecurityMiddleware(config));
  app.use(createRequestContextMiddleware());
  app.use(
    createHttpLoggerMiddleware({
      enabled: process.env.NODE_ENV !== "test" && process.env.NODE_TEST_CONTEXT === undefined,
    })
  );
  app.use(express.json({ limit: "128kb" }));
  app.use("/api", createSessionMiddleware(authService));

  app.use(
    "/api",
    createHealthRouter({ config, voiceReady, dbReady, authEnabled, journalStore, pingDb: options.pingDb })
  );
  app.use("/api", createAuthRouter({ config, authService, limiter }));
  app.use("/api", createProfileRouter({ config, authService, journalStore, progressStore, limiter }));
  app.use(
    "/api",
    createGdprRouter({
      config,
      deps: { journalStore, progressStore, flashcardService, workflow, authService },
      limiter,
    })
  );
  app.use("/api", createVoiceRouter({ config, limiter }));
  app.use("/api", createSettingsRouter({ config, limiter }));
  app.use("/api", createJournalRouter({ journalStore, limiter }));
  app.use("/api", createSearchRouter({ journalStore, limiter }));
  app.use("/api", createSrsRouter({ flashcardService, journalStore, limiter }));
  app.use("/api", createBooksRouter({ config, progressStore, limiter }));
  app.use("/api", createTranslateRouter({ config, limiter }));
  app.use("/api", createDebateRouter({ config, workflow, limiter }));
  app.use("/api", createMemoryRouter({ workflow, limiter }));
  app.use("/api", createGroupsRouter({ config, workflow, limiter }));

  app.use(express.static(fileURLToPath(new URL("../../web/dist", import.meta.url))));
  app.use(apiErrorHandler);

  return app;
}
