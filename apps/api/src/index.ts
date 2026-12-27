import { createApp } from "./app.js";
import { createAuthService, createSupabaseAuthProvider } from "./auth.js";
import { loadConfig } from "./config.js";
import { runMigrations } from "./db/migrator.js";
import { createPostgresPool } from "./db.js";
import { invalidateGroupDigestCache } from "./debate.js";
import { createNoopJournalStore, createPostgresJournalStore } from "./journalStore.js";
import { getMemoryAdapter, logMemoryError } from "./memory.js";
import { createEphemeralMemoryStore, openPostgresMemoryStoreFromPool } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createPostgresProfileStore } from "./profileStore.js";
import { createNoopProgressStore, createPostgresProgressStore } from "./progressStore.js";
import { createPostgresFlashcardStore } from "./srs/postgresStore.js";
import { createFlashcardService, createInMemoryFlashcardStore } from "./srs/service.js";
import { createPostgresUploadStore } from "./uploadStore.js";
import { setUploadStore } from "./uploads.js";
import { attachVoiceGateway } from "./voiceGateway.js";

const config = loadConfig();
const databaseUrl = process.env.MEMORY_DATABASE_URL?.trim();
if (config.hindsightMode === "live" && !databaseUrl) {
  console.error("Live memory requires MEMORY_DATABASE_URL for durable recovery.");
  process.exit(1);
}
if (config.authRequired && !databaseUrl) {
  console.error("Supabase Auth requires MEMORY_DATABASE_URL for user profiles.");
  process.exit(1);
}

const pool = databaseUrl ? createPostgresPool(databaseUrl) : undefined;
try {
  if (pool && process.env.AUTO_MIGRATE !== "0") {
    const migration = await runMigrations(pool);
    if (migration.applied.length > 0) {
      console.log(`Applied SQL migrations: ${migration.applied.join(", ")}`);
    }
  }
  const store =
    pool && config.hindsightMode !== "off"
      ? await openPostgresMemoryStoreFromPool(pool)
      : createEphemeralMemoryStore();
  const journalStore = pool ? await createPostgresJournalStore(pool) : createNoopJournalStore();
  const progressStore = pool ? await createPostgresProgressStore(pool) : createNoopProgressStore();
  const flashcardStore = pool
    ? await createPostgresFlashcardStore(pool)
    : createInMemoryFlashcardStore();
  const flashcardService = createFlashcardService(flashcardStore);
  const authService =
    pool && config.authRequired
      ? createAuthService(
          createSupabaseAuthProvider(config),
          await createPostgresProfileStore(pool),
          { enabled: true, isProduction: config.isProduction }
        )
      : undefined;
  if (pool) {
    setUploadStore(await createPostgresUploadStore(pool));
    console.log(
      `Postgres persistence enabled (memory, journal, uploads, progress, flashcards${authService ? ", auth" : ""}).`
    );
  } else if (config.hindsightMode === "demo") {
    console.warn("Demo memory is ephemeral. Set MEMORY_DATABASE_URL to enable restart recovery.");
  }

  const workflow = createMemoryWorkflow(store, getMemoryAdapter(config), {
    onGroupApproved: invalidateGroupDigestCache,
  });
  const app = createApp(config, workflow, {
    voiceReady: true,
    journalStore,
    progressStore,
    flashcardService,
    dbReady: Boolean(pool),
    pingDb: pool ? () => pool.query("SELECT 1").then(() => undefined) : undefined,
    authService,
  });
  workflow.start();
  const server = app.listen(config.port, config.host, () =>
    console.log(`Shruti API listening on ${config.host}:${config.port} (${config.sarvamMode})`)
  );
  const voiceGateway = attachVoiceGateway(server, { config, workflow, authService });
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(1), 10_000);
    forceTimer.unref();
    // Close WebSockets first so server.close() doesn't stall on open upgrade sockets.
    void voiceGateway
      .closeAll()
      .catch(() => {})
      .then(() => new Promise<void>((resolve) => server.close(() => resolve())))
      .then(() => workflow.stop())
      .then(() => pool?.end())
      .then(() => {
        clearTimeout(forceTimer);
        process.exit(0);
      })
      .catch(() => process.exit(1));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch (error) {
  logMemoryError("startup", error);
  await pool?.end().catch(() => {});
  process.exitCode = 1;
}
