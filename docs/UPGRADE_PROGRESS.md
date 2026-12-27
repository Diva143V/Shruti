# Shruti (`Socratic-BookTale`) v2 Upgrade Progress

> Ground-truth log of completed phases, ADRs, verified commands, bundle metrics, and deferred items requiring external npm registry access or follow-up sessions.

## Baseline (2026-12-27, branch `fix/goal-review-fixes`, HEAD `5ec58be`)
- Node: `v26.15.0` (prod target Node 22) / npm `11.21.3`
- Tests: `156/156` passed (20 hard-coded `*.test.ts` files, `40.64s`)
- Build: `tsc --noEmit` + `vite build` (`3.58s`)
  - `dist/assets/workspace-DV8EMO4x.js`: `770.74 kB` (gzip `234.42 kB`)
  - `dist/assets/landing-79zMrMo2.js`: `30.19 kB` (gzip `9.15 kB`)
  - `dist/assets/x-xtm6aTtC.js`: `225.47 kB` (gzip `71.46 kB`)
  - `dist/assets/workspace-DYCickUU.css`: `89.61 kB` (gzip `16.87 kB`)
  - `dist/assets/landing-Cnbz3jjZ.css`: `34.28 kB` (gzip `8.49 kB`)
  - `dist/assets/pdf.worker.min-qwK7q_zL.mjs`: `1,046.21 kB`
- Catalog count (ground truth): **33 books** (12 classic, 12 modern, 9 sacred) — note task summary said 24.

## Environment Constraints Observed
- **Sandbox network disabled:** External npm installs (`@biomejs/biome`, `husky`, `vitest`, `drizzle-orm`, `pg-boss`, `ioredis`, `@tanstack/*`, `zustand`, `@playwright/test`, `@axe-core/playwright`, `tesseract.js`, `mammoth`, `ts-fsrs`, `@xyflow/react`, `vite-plugin-pwa`, `dexie`, `pino`, `@opentelemetry/sdk-node`, `helmet`) are deferred until run in an environment with registry access.
- **`.git/` read-only in sandbox:** Branching/commits are left to the host environment outside the sandbox.

---

## Completed Slices (Zero New External Dependencies)

### Phase 0 — Compiled Build, Glob Test Runner & Reproducible Dev Stack (`COMPLETE — Offline Scope`)
- `scripts/run-tests.mjs`: Cross-platform recursive `*.test.ts` runner (`--conditions=development --import tsx --test`).
- `scripts/copy-migrations.mjs`: Cross-platform SQL migration copy to `apps/api/dist/db/migrations`.
- `packages/shared/tsconfig.build.json` + conditional `exports` (`development` -> `./src/index.ts`, `import` -> `./dist/index.js`).
- `apps/api/tsconfig.build.json` (`NodeNext` ESM) compiling `@book-tale/api` to `apps/api/dist/index.js` (`npm start` runs `node`, no `tsx` in prod).
- `Dockerfile` (multi-stage Node 22 Alpine, non-root `node` user, `HEALTHCHECK /api/health/ready`), `.dockerignore`, `docker-compose.yml` (`pgvector/pgvector:pg16`, optional `valkey:8` profile, `api`).
- `.github/workflows/ci.yml`: Parallel `typecheck`, `test`, `build` (with compiled binary startup smoke test), `security-audit`.
- `.gitleaks.toml`: Secret scanning rules for Sarvam & Supabase keys.
- `render.yaml`: Added auto-generated `ENCRYPTION_MASTER_KEY`.
- `docs/adr/0001-compiled-api-and-modular-architecture.md`.

### Phase 1 — Deep-Module Refactor (`COMPLETE — All Major Monoliths Decomposed`)

#### Backend & Shared
| File | Before (lines) | After (lines) | Extracted To |
| --- | ---: | ---: | --- |
| `packages/shared/src/index.ts` | 634 | 7 | `types/{books,auth,voice,debate,memory,translate}.ts`, `text.ts` |
| `apps/api/src/books.ts` | 1,470 | 8 | `catalog/data/{classics,modern,sacred}.ts`, `catalog/index.ts` (O(1) `Map` indexes, 62 lines) |
| `apps/api/src/app.ts` | 1,334 | 73 | `middleware/{security,rateLimit,requestContext,errorHandler,authSession}.ts`, `routes/{helpers,health,auth,profile,voice,settings,journal,books,translate,debate,memory,groups}.ts` |
| `apps/api/src/voiceGateway.ts` | 1,598 | 11 | `voice/{protocol,sentenceSplitter,sttClient,ttsStream,providers,gateway}.ts` |
| `apps/api/src/debate.ts` | 747 | 18 | `debate/{digestCache,prompts,sarvamChat,segments,orchestrator}.ts` (deduped `ABBREVIATIONS` via `voice/sentenceSplitter.ts`) |
| `apps/api/src/memory.ts` | 726 | 46 | `memory/{errors,bankIds,readerOps,groupQueue}.ts`, `memory/adapters/{noop,inMemory,hindsight}.ts` |
| `apps/api/src/auth.ts` | 618 | 19 | `auth/{schemas,cookies,supabaseProvider,service}.ts` |

#### Frontend
| File | Before (lines) | After (lines) | Extracted To |
| --- | ---: | ---: | --- |
| `apps/web/src/style.css` | 4,787 | 12 | `styles/01-base-shell.css` .. `styles/08-sacred-and-reader.css` via CSS `@layer` in exact original cascade order (all 8 files verified brace-balanced `diff=0`) |
| `apps/web/src/components/Debate.tsx` | 1,929 | 1 | `features/debate/{types,DigestCard,MessageBubble,Composer,DebateSidebar,RecapModal,ShareGroupModal,DebateView}.tsx` (added focus restoration on `RecapModal`/`ShareGroupModal`) |
| `apps/web/src/components/BookReader.tsx` | 1,094 | 1 | `features/reader/{audioPlayback,UploadedPdfReader,CuratedStoryReader,BookReaderView}.tsx` |
| `apps/web/src/components/Narration.tsx` | 1,078 | 1 | `features/narration/{sections,TranslateBar,NarrationDock,NarrationView}.tsx` |
| `apps/web/src/audio/audioEngine.ts` | 1,039 | 1 | `audio/{presets,bufferCache,ducking,ambienceLayer,sfxLayer,engine}.ts` |

Remaining mid-sized files (not yet split — good follow-up targets):
- Backend: `bookAudioProfiles.ts` (594), `pdfTextExtractor.ts` (583), `uploads.ts` (510)
- Frontend: `Home.css` (1,451), `Home.tsx` (837), `main.tsx` (766), `Journal.tsx` (757), `Library.tsx` (676), `VoiceSettingsPanel.tsx` (615), `api.ts` (600), `ProfilePage.tsx` (598), `voice.ts` (508)

### Phase 2 — Security Vault, Cache Store, SQL Migrations & Adaptive Backoff (`COMPLETE — Offline Scope`)
- `apps/api/src/security/keyVault.ts`: AES-256-GCM envelope encryption (`v1:iv:tag:ciphertext`) via `node:crypto` with strict canonical base64url validation and non-empty ciphertext checks.
- `apps/api/src/userKeys.ts`: Stores only AES-256-GCM envelopes in RAM (zero plaintext Sarvam keys resting in memory).
- `apps/api/src/infra/cacheStore.ts`: Bounded LRU `CacheStore` with TTL expiry, `deleteByPrefix`, eviction tracking, and Prometheus hit/miss metrics (wired into `routes/voice.ts`).
- `apps/api/src/db/migrations/0001_core_tables.sql` & `0002_v2_features.sql`: Baseline + additive v2 tables, all with `ENABLE ROW LEVEL SECURITY` and `REVOKE ALL FROM PUBLIC, anon, authenticated`.
- `apps/api/src/db/migrator.ts`: Checksum-verified transactional SQL migration runner compatible with `pg.Pool` (with Postgres advisory lock `pg_advisory_lock`) and PGlite.
- `apps/api/src/index.ts`: Wired `runMigrations(pool)` on startup when `MEMORY_DATABASE_URL` is configured (opt-out via `AUTO_MIGRATE=0`), preserving expand/contract compatibility with existing `*Store.ts` inline DDL.
- `apps/api/src/memoryWorkflow.ts`: Adaptive exponential backoff + jitter (2s active, up to 30s idle, up to 60s on errors) with instant `wake()` and `wakePending` latch; verified via deterministic deferred-promise concurrency unit test.

### Phase 3 / 5 / 6 / 8 / 9 / 10 — OpenAPI 3.1, Glossary, Personas, Security Hardening, Themes, Modal & Observability (`OFFLINE FOUNDATIONS COMPLETE`)
- `apps/api/src/openapi.ts`: OpenAPI 3.1 spec (39 documented paths, security schemes) served at `GET /api/openapi.json`.
- `apps/api/src/observability/logger.ts`: Structured JSON / dev logger with `x-request-id` correlation and recursive secret redaction.
- `apps/api/src/observability/metrics.ts`: Prometheus exposition collector served at `GET /api/metrics` (bounded route cardinality, query strings stripped, case-insensitive Bearer check). **Wired `setActiveWsConnections` and `incVoiceTurn` (`completed`/`interrupted`/`error`) into `apps/api/src/voice/gateway.ts`.**
- `apps/api/src/middleware/security.ts`: CSP, HSTS, security headers, `ALLOWED_ORIGINS` CORS allowlist, and case-insensitive CSRF `Origin` verification on unsafe `/api/*` methods.
- `apps/api/src/middleware/authSession.ts`: Normalized `req.path.toLowerCase()` for `PUBLIC_API_PATHS` (unit tested in `authSession.test.ts`).
- `apps/api/src/security/promptGuard.ts`: **Wired into `apps/api/src/debate/prompts.ts` & `orchestrator.ts`** for `pdf_passage`, **`verse_ref`**, `reader_memory`, `group_memory` (including digest group tensions), `interrupted_segment`, `custom_prompt`, `debate_transcript`, uploaded book metadata (`title`/`author`/`thesis`) — using `wrapSanitizedJsonBlock` so large or quote-heavy JSON blocks are never truncated mid-string. Covered by red-team tests in `apps/api/src/debate/prompts.test.ts`.
- **Phase 5 — Pronunciation Glossary:** `apps/api/src/voice/glossary.ts` (built-in Sanskrit/Indic scholarly phonetic hints scoped to `en-IN` + custom overrides, NFC-normalized single-pass non-cascading Unicode word-boundary replacement including combining marks `\p{M}`, separate case-sensitive/insensitive maps) wired before Bulbul TTS in `apps/api/src/voice/ttsStream.ts` and `apps/api/src/routes/voice.ts` (expanding before `chunkTextForPro` so chunks stay within REST limits) without altering displayed text.
- **Phase 6 — Socratic Personas & Smart Action Chips:** Added `SocraticPersonaId`, `SOCRATIC_PERSONAS`, `SMART_ACTION_CHIPS`, and optional `persona` field in `packages/shared/src/types/debate.ts`; wired optional `persona` directive through `apps/api/src/debate/prompts.ts`, `orchestrator.ts`, and `apps/api/src/routes/debate.ts` (default/omitted/`balanced` is a strict no-op).
- **Phase 8 — Security Helpers:**
  - `apps/api/src/security/fileValidation.ts`: Strict magic-byte validation (`pdf` requiring `%PDF-[12]\.[0-9]`, 8-byte `png`, marker-validated `jpeg`, `webp`), wired into `apps/api/src/uploads.ts` (`createUpload` and `detectImageFormat`).
  - `apps/api/src/security/urlGuard.ts`: SSRF-safe URL validator blocking non-HTTP(S), credentials, local/metadata hostnames, RFC1918, loopback, link-local, CGNAT, obfuscated IPv4 literals, and private/mapped/expanded/NAT64/6to4/Teredo/discard IPv6 hosts via canonical 8-hextet parsing (`isPrivateOrReservedIp` exported for DNS-pinning fetches).
  - `apps/api/src/memory/bankIds.ts`: Added `generateGroupInviteCode` (16-char unbiased cryptographic invite code, min 12 chars) and `isStrongInviteCode`, preserving legacy `deriveGroupHash` compatibility for existing short codes.
- **Phase 9 — Themes, CSS `@layer` Fix & Accessible `<Modal>`:**
  - Wrapped `apps/web/src/components/BookReader.css` in `@layer reader { ... }`, moved `brand.css`/`style.css`/`workspace-motion.css` imports above component imports in `apps/web/src/main.tsx` (fixing inverted Vite 8 bundle layer order so compiled CSS emits `base < library < dialog < debate < responsive < journal < polish < reader`), and added the mobile `@media (max-width: 640px)` `.reader-view-toggle button` rule.
  - Added 4 editorial themes (`parchment`, `sepia`, `dark`, `high-contrast`) via `[data-theme="..."]` CSS tokens in `apps/web/src/brand.css` & `apps/web/src/styles/01-base-shell.css` including theme-aware reader pane, story sheet, PDF sheet, and callout variables (verified `>= 6.49:1` reader/callout contrast and `>= 5.56:1` core token contrast across all 4 themes), plus `apps/web/src/theme.ts` invoked on boot in `apps/web/src/main.tsx`.
  - Created reusable accessible `apps/web/src/components/Modal.tsx` (module-level modal stack for nested `Escape` isolation, `Tab`/`Shift+Tab` focus trap using `getClientRects()`, backdrop close, `isConnected`-guarded focus restoration); refactored `RecapModal.tsx` and `ShareGroupModal.tsx` onto `<Modal>` and removed duplicated inline modal focus-trap code from `DebateView.tsx`.
  - Confirmed workspace skip-to-content link is active in `apps/web/src/main.tsx` (`#main-content`).

---

## Verification Record
- **Baseline -> Prior -> Review Round -> Prior Attempt -> Final Audit:** `156/156` (20 files) -> `174/174` (29 files) -> `180/180` (30 files) -> `197/197` (35 files) -> **`198/198` (35 files)**.
- **Current Full Build (`npm run build` + final `npm run build:web`):**
  - `typecheck` (`tsc --noEmit`) + `build:shared` + `build:api` (with SQL migration copy) + `build:web` (`vite build` v8.4.6, 2,310 modules, `2.83s`): **PASS**
  - Bundle metrics vs. baseline:
    - `dist/assets/workspace-BvKtduOx.js`: `775.99 kB` (gzip `238.14 kB`) [baseline `770.74 kB` / `234.42 kB`]
    - `dist/assets/landing-FbBAz9t6.js`: `30.19 kB` (gzip `9.15 kB`) [unchanged]
    - `dist/assets/x-BvkGxq_r.js`: `225.47 kB` (gzip `71.46 kB`) [unchanged]
    - `dist/assets/workspace-e3NUacVY.css`: `91.68 kB` (gzip `17.43 kB`) [baseline `89.61 kB` / `16.87 kB`]
    - `dist/assets/landing-Cnbz3jjZ.css`: `34.28 kB` (gzip `8.49 kB`) [unchanged]
    - `dist/assets/pdf.worker.min-qwK7q_zL.mjs`: `1,046.21 kB` [unchanged]
  - Compiled CSS `@layer` order verified in `dist/assets/workspace-e3NUacVY.css`: `base < library < dialog < debate < responsive < journal < polish < reader` (zero hardcoded `#fffbf4`/`#fff7e8`/`#f8e9cf`/`#e3c9a3`/`#e6d5c2`/`#f0ddbd` inside `@layer reader`).
- **Current Full Test Suite (`npm test`):**
  - `node scripts/run-tests.mjs`: **198/198 pass, 0 fail** across **35 test files** (`52.16s`), including regression tests for:
    - `apps/api/src/middleware/authSession.test.ts` (case-normalized `PUBLIC_API_PATHS`, 401/503/legacy cookie)
    - `apps/api/src/voiceGateway.test.ts` (`activeWs` gauge + `completed`/`interrupted`/`error` turn counters)
    - `apps/api/src/voice/glossary.test.ts` (IAST rewrites, NFD-decomposed Unicode, combining-mark boundaries, mixed caseSensitive/insensitive custom entries, native-script preservation, non-cascading replacement)
    - `apps/api/src/security/fileValidation.test.ts` (PDF `%PDF-[12].[0-9]` / PNG / JPEG / WEBP magic bytes & spoofing rejection)
    - `apps/api/src/security/urlGuard.test.ts` (SSRF blocking: RFC1918, loopback, metadata, obfuscated IPv4, canonical IPv6 expanded/mapped/NAT64/6to4/Teredo/discard)
    - `apps/api/src/memory/bankIds.test.ts` (16-char unbiased invite codes + legacy compatibility)
    - `apps/api/src/debate/prompts.test.ts` (`verse_ref` XML breakout guard + optional Socratic persona directives)
- **WCAG 2.2 AA Contrast Script (Node):** **ALL PASS** for reader pane gradients, story sheet gradients, and callout badges across all 4 themes (`min=6.49:1`); core theme tokens verified earlier (`32/32 PASS`, `min=5.56:1`).
- **Compiled Production Binary Smoke Test (prior round; not re-run in this round):** `node apps/api/dist/index.js` passed health, catalog (`33` books), openapi (`39` paths), metrics auth, and CSRF checks.
- **NOT verified:** Real browser visual/DOM/keyboard inspection (no Playwright/browser in sandbox, including `<Modal>` focus trap/restoration, all 4 themes visually, and desktop/mobile `.reader-view-toggle` rendering), UI controls for selecting themes/personas/smart action chips/custom glossary entries (foundations & CSS/shared definitions ready; UI wiring deferred), Docker build, live Postgres migrations (SQL tested on PGlite + mocked advisory lock), live Sarvam/Supabase/Hindsight calls, DNS-rebinding fetch wrapper using `isPrivateOrReservedIp`, and npm-registry-dependent Phases 3–11.

---

## Exact Next Steps
1. **Commit working tree** outside the sandbox in atomic commits (Phase 0, backend splits, promptGuard + migrator + wakePending test, frontend splits + CSS `@layer` split, Phases 3–11 v2 upgrade + 4 closed wiring gaps) and **open PR to `chvnagarjunababu14-boop/Socratic-BookTale`**.
2. **Install Playwright browser binaries outside the sandbox** (`npx playwright install chromium`) and run `npm run test:e2e`.
3. **Live-infra verification:** Run against real Postgres/pg-boss/Redis/Supabase/Sarvam credentials (and HTTPS external web article fetch with real DNS).

---

## Phases 3–11 Execution Log (2026-12-27 — Deferred Packages Installed & Wired)

> See [`docs/ARCHITECTURE_V2.md`](./ARCHITECTURE_V2.md) for the full Mermaid diagram and module map.

### Completed
- **Tooling & Quality Gates:** Added `biome.json` (`lint`, `format`, `check`), `vitest.config.ts` (`test:vitest`, `test:coverage`), `drizzle.config.ts`, `playwright.config.ts`, `e2e/smoke.spec.ts`, `e2e/a11y.spec.ts` (`@axe-core/playwright`), and `scripts/load-test.mjs`.
- **Backend Upgrades:**
  - `apps/api/src/db/schema.ts`: Drizzle ORM schema matching `0001_core_tables.sql` & `0002_v2_features.sql`.
  - `apps/api/src/observability/logger.ts`: Upgraded to `pino` + `pino-http` middleware preserving recursive secret redaction & `x-request-id`.
  - `apps/api/src/middleware/security.ts`: Integrated `helmet` (CSP, conditional HSTS, frameguard, referrerPolicy) while keeping CORS allowlist & case-insensitive CSRF Origin protection.
  - `apps/api/src/middleware/rateLimit.ts`: Integrated `express-rate-limit` with IPv6-safe `ipKeyGenerator`.
  - `apps/api/src/infra/cacheStore.ts`: Added optional `ioredis` backend (`REDIS_URL`) with graceful fallback to bounded LRU.
  - `apps/api/src/infra/queueAdapter.ts`: Added `pg-boss` durable queue adapter with non-blocking in-memory FIFO retry/dead-letter fallback.
  - `apps/api/src/ingestion/`: Unified `DocumentParser` for **DOCX (`mammoth`)**, **EPUB (`jszip`)**, **Markdown/TXT**, and **SSRF-safe Web Articles (`@mozilla/readability` + `linkedom` + `urlGuard.ts`)** + semantic chunking (`chunking.ts`), exposed at `POST /api/books/import`.
  - `apps/api/src/rag/`: Pluggable `EmbeddingProvider` (local hash default) + BM25-lite & vector RRF hybrid retriever exposed at `GET /api/search`.
  - `apps/api/src/srs/`: `ts-fsrs` v6 flashcard scheduling service + routes (`/api/flashcards*`) + Obsidian Markdown ZIP export (`jszip`, `GET /api/export/obsidian`).
  - `apps/api/src/security/gdpr.ts` & `routes/gdpr.ts`: Secret-free GDPR export (`GET /api/account/export`) & confirmed account deletion (`DELETE /api/account`).
  - `apps/api/src/openapi.ts`: Upgraded to `@asteasolutions/zod-to-openapi` (Zod 4) generating OpenAPI 3.1.0 with **47 documented paths**.
- **Frontend Upgrades:**
  - Wired **TanStack Query v5 (`QueryClientProvider`)**, **Zustand** stores (`useThemeStore`, user-scoped `useVoiceSettingsStore`, user-scoped `useReaderPrefsStore` reset on logout), and **Dexie** IndexedDB offline store (`apps/web/src/offline/db.ts`).
  - Added **ThemeSwitcher** (header + profile), **PronunciationGlossaryEditor** (profile), **CommandPalette** (`Ctrl/Cmd+K`), **KeyboardShortcutsModal** (`?`), and **Socratic Persona + Smart Action Chips** wired into `Debate` (`Composer`/`DebateView`).
  - Added lazy-loaded **FlashcardsView** (`#/flashcards`, `ts-fsrs`) and **KnowledgeGraphView** (`#/graph`, `@xyflow/react`, pure `graphData.ts`).
  - Configured **vite-plugin-pwa** (Workbox) in `apps/web/vite.config.ts`, preserving dual entry `index.html` + `app/index.html` and caching `book-covers.png` / `pdf.worker` / catalog at runtime.

### Verification Record (Post Phases 3–11 + Adversarial Review Fixes)
- **Fixes applied in review round:**
  - `apps/web/src/main.tsx`: Switched Zustand storage scope to `"anon"` before clearing session state (preventing logout from wiping the signed-out user's saved pronunciation glossary, voice prefs, font scale, and persona in `localStorage`) and added `queryClient.clear()` on logout.
  - `apps/api/src/middleware/rateLimit.ts`: Fixed `rateLimitByIp` to key strictly by IP even when authenticated, and wired explicit `express-rate-limit` `MemoryStore` instances so `limiter.clear()` resets rate limit counters.
  - `apps/api/src/progressStore.ts` & `apps/api/src/security/gdpr.ts`: Added `clearOwner` to `ProgressStore` and invoked it inside `deleteAccountData` so GDPR deletion clears exported reading progress.
  - `apps/api/src/ingestion/parsers.ts`: Added EPUB decompressed entry/total size guards (2 MB / 16 MB) against zip bombs and streaming byte-cap reading for web article fetches (cancelling body past 2 MB).
  - `apps/api/src/rag/hybridSearch.ts` & `apps/api/src/routes/search.ts`: Added `precomputedEmbeddings` and cached the immutable 33-book catalog embeddings (`GET /api/search` improved from `41.1 rps / p50 186ms` to `228.1 rps / p50 32.7ms`).
  - `apps/api/src/infra/cacheStore.ts`: Escaped Redis glob metacharacters (`\`, `*`, `?`, `[`, `]`) before `SCAN MATCH` and returned fallback deletion result when Redis throws.
  - `apps/api/src/observability/logger.ts`: Added `pinoHttp` `err` serializer scrubbing inline secrets from `err.message`/`err.stack`.
  - `apps/web/src/components/CommandPalette.tsx`: Removed `books.slice(0, 40)` before filtering so uploaded books past index 39 remain searchable.
  - `apps/web/src/features/srs/FlashcardsView.tsx`: Ignored global `Space`/`1-4` hotkeys while a `[role="dialog"]` modal is open, and tracked seeded state per owner scope so deleted starter cards do not resurrect.
  - `biome.json`: Updated `recommended` to `"preset": "recommended"` and removed deprecated trailing `/**` folder ignore globs.
- **Typecheck (`npm run typecheck`):** PASS (0 errors).
- **Biome check (`biome.json` + 17 edited v2 files):** PASS (0 errors, 0 warnings, 0 infos).
- **Node test suite (`npm test`):** **222/222 pass, 0 fail** across **44 files** (single uninterrupted pass), including real minimal OOXML `.docx` `mammoth` extraction, EPUB zip-bomb/streamed web 413 rejection, `rateLimitByIp` + `clear()`, `pinoHttp` error scrubbing, GDPR `readingProgress` deletion, Redis glob escaping, `precomputedEmbeddings`, and logout storage-scope preservation.
- **Vitest (`npm run test:vitest`):** PASS (`1/1` test file, `stores.vitest.ts`).
- **Production Build (`npm run build`):** PASS (typecheck + shared + api + SQL migrations + web + Workbox `sw.js` with 22 precache entries / `1354.87 KiB`).
  - Bundle sizes vs. baseline:
    - `dist/assets/workspace-BPv4jYO5.js`: `920.12 kB` (gzip `283.50 kB`) [baseline `770.74 kB` / `234.42 kB`]
    - `dist/assets/workspace-Bhe0tI3_.css`: `97.00 kB` (gzip `18.47 kB`) [baseline `89.61 kB` / `16.87 kB`]
    - `dist/assets/landing-DhnEOIRh.js`: `30.19 kB` (gzip `9.15 kB`) [unchanged]
    - `dist/assets/FlashcardsView-DRUACbHr.js`: `31.53 kB` (gzip `10.33 kB`) [lazy]
    - `dist/assets/KnowledgeGraphView-CyuU3vcn.js`: `247.41 kB` (gzip `84.69 kB`) [lazy]
    - `dist/assets/KnowledgeGraphView-BNjmgm1_.css`: `16.03 kB` (gzip `2.71 kB`) [lazy]
- **Compiled Production API Smoke Test (`node apps/api/dist/index.js`):** PASS (`health: 200`, `cspPresent: true`, `hstsPresent: true`, `books: 33`, `openapiVersion: "3.1.0"`, `openapiPaths: 47`, `searchHits: 3`, `metricsUnauth: 401`, `metricsAuth: 200`, `csrfBlocked: 403`, `flashcards: 200`, `appHtml: 200`, `swJs: 200`, `gdprExport: 200`, `gdprDelBadConfirm: 400`).
- **Load Smoke Benchmark (`scripts/load-test.mjs`, 40 req/endpoint, concurrency 8):** 0 errors — `/api/health`: `232.8 rps` (`p50 14.7ms`, `p95 56.3ms`), `/api/catalog`: `428.5 rps` (`p50 17.5ms`, `p95 21.2ms`), `/api/search?q=dharma&limit=5`: `228.1 rps` (`p50 32.7ms`, `p95 42.4ms`).
- **Not verified:** Real browser/Playwright execution (browser binaries absent), live Postgres/pg-boss/Redis/Supabase/Sarvam connections, and `npm run test:coverage`.

---

## Final 4 Wiring Gaps Closed (2026-12-27 — Ready for Commit & PR to `chvnagarjunababu14-boop/Socratic-BookTale`)

### Closed Gaps
1. **Postgres/Drizzle-backed `FlashcardStore` + `FlashcardsView` sync**
   - Added additive migration `apps/api/src/db/migrations/0003_flashcard_fsrs_fields.sql` and matching columns (`scheduled_days`, `learning_steps`, `state`) in `apps/api/src/db/schema.ts` for lossless FSRS persistence without altering `0002_v2_features.sql`.
   - Implemented `apps/api/src/srs/postgresStore.ts` (`drizzle-orm/node-postgres` with `hashOwner`, `lockDownPublicTable`, and idempotent DDL) and wired it into `apps/api/src/index.ts` (falling back to `createInMemoryFlashcardStore()` when `MEMORY_DATABASE_URL` is unset).
   - Added typed flashcard client methods in `apps/web/src/api.ts` and updated `apps/web/src/features/srs/FlashcardsView.tsx` to sync load/seed/create/review/delete with `/api/flashcards` (with Dexie offline fallback and `local-` prefix preservation) so server-side Obsidian ZIP exports include UI-created cards.
2. **Custom pronunciation glossary end-to-end**
   - Added `CustomGlossaryEntry` and optional `glossary` on `turn.start`/`turn.text` in `packages/shared/src/types/voice.ts`.
   - Exported `customGlossarySchema` (bounded: max `100` entries, `80`-char term, `120`-char replacement) from `apps/api/src/voice/glossary.ts`.
   - Threaded `glossary` through `apps/api/src/voice/protocol.ts`, `gateway.ts`, `ttsStream.ts`, and `routes/voice.ts` (skipping shared `/api/voice/speak` cache when custom glossary entries are present to avoid cross-user cache collisions).
   - Added `toWireGlossary` in `apps/web/src/stores/useVoiceSettingsStore.ts` and forwarded non-empty glossary entries in `apps/web/src/api.ts` (`speakMessage`) and `apps/web/src/voice.ts` (`startTurn`, `startDigest`) without mutating displayed text.
3. **Persist `POST /api/books/import` documents & chunks**
   - Added `saveImportedDocument` in `apps/api/src/uploads.ts` (UUID `id`, `hasPdfBinary: false`, `source: "upload"`, contiguous page renumbering `1..N`, Postgres `uploadStore` with filesystem `UPLOAD_DIR` fallback).
   - Added `importUpload` multer instance in `apps/api/src/routes/books.ts` (`fields: 8`, `fieldSize: 2048`) while keeping PDF `/api/books/upload` strict at `fields: 0`; validates optional `title`/`author`/`section` metadata (rejecting reserved section names and duplicate array fields with `400`), persists imported files & web articles, and chunks using the real persisted UUID `book.id` (`<book.id>:chunk:<n>`).
   - Updated `apps/api/src/routes/search.ts` to index uploaded/imported document passages (`kind: "passage"`, capped at 20 pages / 4,000 chars each) so body content across full pages is immediately searchable via `GET /api/search`.
4. **IP-pinning in `fetchAndParseWebArticle` (DNS-rebinding protection)**
   - Added `resolvePublicAddresses`, `createPinnedLookup`, and `fetchPinnedUrl` in `apps/api/src/ingestion/parsers.ts` (exported via `ingestion/index.ts`) using `node:http`/`node:https` with `agent: false` (preventing keep-alive socket reuse from bypassing DNS pinning) and a pinned DNS `lookup` callback preserving the `Host` header, TLS SNI `servername`, and certificate verification.
   - Re-validates every redirect hop against `assertSafeExternalUrl` and `isPrivateOrReservedIp`, tries validated public IPv4 addresses before IPv6 with fallback on retryable connection errors, enforces the streaming byte-cap directly inside `res.on("data")` (destroying the socket with `413`), and tears down truncated connections cleanly on `res.on("close")`.
5. **Review round hardening**
   - `apps/web/src/features/srs/FlashcardsView.tsx`: Distinguished `4xx` `ApiError` responses from offline/network errors on create/review/delete (no fake offline creation or silent swallowing on `4xx`), added a per-scope `activeSeedPromises` guard against duplicate starter card creation during concurrent mounts, and updated offline delete/review notices to match actual sync guarantees.
   - `apps/web/src/stores/useVoiceSettingsStore.ts` & `apps/web/src/components/PronunciationGlossaryEditor.tsx`: Aligned term `maxLength={80}` and enforced the 100-entry cap in `upsertGlossaryEntry` and the editor button state (while still allowing updates to existing terms at capacity).

### Verification Record (Final)
- **Typecheck (`npm run typecheck`):** PASS (`0` errors).
- **Biome check (`npx biome check` on the 10 review-edited files):** PASS (`0` errors, `0` warnings; `1` pre-existing `lint/style/useTemplate` info in `apps/api/src/uploads.ts:412`).
- **Node test suite (`npm test`):** **233/233 pass, 0 fail** across **45 test files** (`71.67s`), including:
  - PGlite + migrations + Drizzle `createPostgresFlashcardStore` durability across restarts & Obsidian ZIP export (`srs.test.ts`)
  - `customGlossarySchema` bounds + `/api/voice/speak` glossary substitution without cache collision (`glossary.test.ts`)
  - Voice WS `turn.text` glossary forwarding without mutating `reply.segment.text` + invalid-event rejection (`voiceGateway.test.ts`)
  - `toWireGlossary` mapping/bounds & 100-entry `upsertGlossaryEntry` cap (`stores.test.ts`)
  - `POST /api/books/import` persistence (Postgres/PGlite) -> Library, Reader, `<book.id>:chunk:` IDs, page-1 (>1,200 char) & page-2 `kind: "passage"` Search, reserved-section/duplicate-field 400, sparse-page renumbering, delete, strict PDF `fields: 0`, and zero-DB filesystem persistence (`importPersistence.test.ts`)
  - `createPinnedLookup`, real local HTTP `fetchPinnedUrl` (`Host` preservation, `Connection: close`, in-stream 413 byte-cap rejection, truncated-stream erroring), dual-stack IPv4-first fallback, mixed public+private rejection, per-hop IP pinning, and DNS-rebinding redirect blocking (`ingestion.test.ts`)
- **Vitest (`npm run test:vitest`):** PASS (`1/1` file, `1/1` test, `stores.vitest.ts`).
- **Production Build (`npm run build`):** PASS (typecheck + shared + api + SQL migrations incl. `0003_flashcard_fsrs_fields.sql` + web `2417` modules in `3.57s` + Workbox `sw.js` `22` precache entries / `1358.96 KiB`):
  - `dist/assets/workspace-Bu1hD-oZ.js`: `921.30 kB` (gzip `283.83 kB`)
  - `dist/assets/workspace-Bhe0tI3_.css`: `97.00 kB` (gzip `18.47 kB`)
  - `dist/assets/FlashcardsView-B_gXV0q-.js`: `34.54 kB` (gzip `11.25 kB`) [lazy]
  - `dist/assets/KnowledgeGraphView-DFUxgCUN.js`: `247.41 kB` (gzip `84.69 kB`) [lazy]
  - `dist/assets/landing-DhnEOIRh.js`: `30.19 kB` (gzip `9.15 kB`)
- **Compiled Production API Smoke Test (`node apps/api/dist/index.js`):** PASS (`mig003: true`, `health: 200`, `books: 33`, `openapiVersion: "3.1.0"`, `openapiPaths: 47`, `metricsNoAuth: 401`, `metricsAuth: 200`, `csrf: 403`, `fcCreate: 201`, `fcPersistent: false`, `obsZipBytes: 977`, `obsIsZip: true`, `importStatus: 201`, `chunkIdMatchesBook: true`, `inLibrary: true`, `readingStatus: 200`, `searchPage1DeepHit: true`, `searchPage2Hit: true`, `delBookStatus: 200`, `badGlossaryStatus: 400`, `ssrfBlockStatus: 400`).
- **Ready to commit & PR:** All 4 wiring gaps closed and hardened with zero `any`/`@ts-ignore` in modified/new files. Ready for the host environment to commit on `fix/goal-review-fixes`, push to `fork` (`Diva143V/Socratic-BookTale`), and open a PR against `chvnagarjunababu14-boop/Socratic-BookTale`.
- **Not verified:** Live external Postgres/Supabase/Sarvam/Redis/pg-boss instances, real HTTPS SNI pinning against an external TLS server (local HTTP pinning + keep-alive disable + in-stream byte cap + truncation tested), real browser rendering of `FlashcardsView` sync (`npx playwright install chromium` unavailable in sandbox), and `npm run test:coverage`.
