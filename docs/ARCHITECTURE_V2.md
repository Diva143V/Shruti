# Shruti (`Socratic-BookTale`) v2 Architecture

> Current ground-truth architecture following completion of Phases 0–11 (offline/local scope with all newly installed v2 packages wired into production code).

## System Overview

```mermaid
flowchart TB
  subgraph Client["Web Client (@book-tale/web — React 19 + Vite 8 + PWA)"]
    Landing["Landing Entry (index.html)"]
    Workspace["Workspace Entry (app/index.html)"]
    RQ["TanStack Query v5 (QueryClientProvider)"]
    Zustand["Zustand Stores\n(theme · voiceSettings · readerPrefs)"]
    Dexie["Dexie IndexedDB\n(offline books · flashcards · syncQueue)"]
    SW["Workbox Service Worker (vite-plugin-pwa)\nruntime caching for catalog/PDF worker/covers"]
    UI["Views: Library · Reader · Narration · Debate (Personas + Chips) · Journal · Profile"]
    Lazy["Lazy Chunks\nFlashcardsView (ts-fsrs) · KnowledgeGraphView (@xyflow/react)"]
    Palette["CommandPalette (Ctrl/Cmd+K) · Shortcuts (?) · ThemeSwitcher · Modal"]

    Workspace --> RQ --> UI
    UI --> Zustand
    UI --> Dexie
    UI --> Lazy
    UI --> Palette
    Workspace --> SW
  end

  subgraph Shared["@book-tale/shared"]
    Types["Domain Types · SOCRATIC_PERSONAS · SMART_ACTION_CHIPS · Text Utilities"]
  end

  subgraph API["Backend API (@book-tale/api — Express 5 + Node 22 ESM)"]
    Sec["Security Middleware\nhelmet CSP/HSTS · CORS allowlist · CSRF Origin"]
    Ctx["Request Context & Logging\nx-request-id · pino + pino-http · Prometheus /api/metrics"]
    RL["Rate Limiter\nexpress-rate-limit (IPv6-safe ipKeyGenerator)"]
    Auth["Auth Session & KeyVault\nSupabase Auth · AES-256-GCM BYOK envelopes"]
    Routes["REST Routers (47 OpenAPI 3.1 paths)\nhealth · auth · profile · gdpr · books · search · srs · voice · debate · memory · groups · journal · translate · settings"]
    WS["Voice Gateway (WebSocket)\nSTT/TTS streaming · Pronunciation Glossary"]
    Ingest["Ingestion Pipeline\nmammoth (DOCX) · jszip (EPUB) · MD/TXT · Readability+linkedom (SSRF-safe Web) · chunking"]
    RAG["Hybrid Search (RRF)\nBM25-lite + EmbeddingProvider (local hash fallback)"]
    SRS["SRS & Export\nts-fsrs scheduler · jszip Obsidian vault ZIP"]
    GDPR["GDPR Service\nJSON export · confirmed deletion"]
    OAPI["OpenAPI 3.1 Generator\n@asteasolutions/zod-to-openapi + Zod 4"]

    Sec --> Ctx --> RL --> Auth --> Routes
    Routes --> Ingest
    Routes --> RAG
    Routes --> SRS
    Routes --> GDPR
    Routes --> OAPI
  end

  subgraph Infra["Infrastructure Adapters (Optional External Services)"]
    PG["Postgres / pgvector\nDrizzle ORM schema (db/schema.ts) + SQL migrator"]
    Boss["Queue Adapter\npg-boss (PG) / in-memory FIFO fallback"]
    Redis["Cache Store\nioredis (REDIS_URL) / bounded LRU fallback"]
    External["Sarvam AI · Supabase · Hindsight"]
  end

  Client <-->|HTTPS / JSON / Range PDF| Sec
  Client <-->|WS PCM/JSON| WS
  API --> PG
  API --> Boss
  API --> Redis
  WS --> External
  Routes --> External
  Client -.types.-> Shared
  API -.types.-> Shared
```

## Key Modules Added / Upgraded in v2

### Tooling & Quality Gates
- `biome.json`: Formatting, import organization, `noExplicitAny`, and `a11y` lint rules.
- `vitest.config.ts`: Vitest v5 + V8 coverage configuration (coexists cleanly with `node:test` via `npm test`).
- `drizzle.config.ts`: Drizzle Kit PostgreSQL configuration targeting `apps/api/src/db/schema.ts`.
- `playwright.config.ts` & `e2e/{smoke,a11y}.spec.ts`: Desktop + mobile E2E & WCAG 2.2 AA `@axe-core/playwright` specs.
- `scripts/load-test.mjs`: Zero-dependency concurrent smoke benchmark.

### Backend (`apps/api/src/`)
| Module | Responsibility | Primary Library |
| --- | --- | --- |
| `db/schema.ts` | Full Drizzle ORM table schema matching `0001_core_tables.sql` & `0002_v2_features.sql` | `drizzle-orm` |
| `observability/logger.ts` | Structured JSON/dev logger, recursive secret redaction, `pino-http` middleware with `x-request-id` | `pino`, `pino-http` |
| `middleware/security.ts` | Tuned CSP, conditional HSTS, frameguard, referrer policy, CORS allowlist, case-insensitive CSRF Origin guard | `helmet` |
| `middleware/rateLimit.ts` | IPv6-safe rate limiting middleware preserving `RateLimiter` contract | `express-rate-limit` |
| `infra/cacheStore.ts` | Optional Redis/Valkey backend (activated only when `REDIS_URL` is set) with bounded LRU fallback | `ioredis` |
| `infra/queueAdapter.ts` | Durable Postgres job queue with non-blocking in-memory FIFO retry/dead-letter fallback | `pg-boss` |
| `ingestion/*` | Unified `DocumentParser` for DOCX, EPUB, MD, TXT, and SSRF-safe web articles + semantic chunking | `mammoth`, `jszip`, `@mozilla/readability`, `linkedom` |
| `rag/*` | Pluggable `EmbeddingProvider` (local hash default) + BM25-lite & vector RRF hybrid retriever (`GET /api/search`) | `node:crypto` |
| `srs/*` | FSRS flashcard scheduling service & routes + Obsidian Markdown vault ZIP export (`GET /api/export/obsidian`) | `ts-fsrs`, `jszip` |
| `security/gdpr.ts`, `routes/gdpr.ts` | Secret-free GDPR JSON export (`GET /api/account/export`) & confirmed deletion (`DELETE /api/account`) | `zod` |
| `openapi.ts` | OpenAPI 3.1.0 contract covering **47 paths** | `@asteasolutions/zod-to-openapi`, `zod` |

### Frontend (`apps/web/src/`)
| Module | Responsibility | Primary Library |
| --- | --- | --- |
| `queryClient.ts` | TanStack Query v5 `QueryClient` provider wired at app root | `@tanstack/react-query` |
| `stores/*` | `useThemeStore`, user-scoped `useVoiceSettingsStore` (pronunciation glossary), user-scoped `useReaderPrefsStore` (persona & fontScale) | `zustand` |
| `offline/db.ts` | IndexedDB offline store for cached books, flashcards, and sync queue | `dexie` |
| `components/ThemeSwitcher.tsx` | 4-theme switcher (`parchment`, `sepia`, `dark`, `high-contrast`) in header & profile | `lucide-react` |
| `components/CommandPalette.tsx` | Accessible `Ctrl/Cmd+K` combobox/listbox palette for navigation, books, themes, and tools | `<Modal>` |
| `components/KeyboardShortcutsModal.tsx` | `?` shortcut reference modal | `<Modal>` |
| `components/PronunciationGlossaryEditor.tsx` | Custom phonetic override editor in Profile | `zustand` |
| `features/debate/{Composer,DebateView}.tsx` | Socratic persona selector & smart action chips wired to `/api/debate` | `@book-tale/shared` |
| `features/srs/FlashcardsView.tsx` | Lazy-loaded offline-first FSRS review UI with keyboard controls & Obsidian export link | `ts-fsrs`, `dexie` |
| `features/graph/{graphData,KnowledgeGraphView}.tsx` | Lazy-loaded interactive book & journal connection graph | `@xyflow/react` |
| `vite.config.ts` | Dual-entry PWA build generating `sw.js`, `registerSW.js`, and `manifest.webmanifest` | `vite-plugin-pwa` |

## Known Limitations & Deferred Live-Infra Items
1. **Live database / Redis / external API wiring:** `apps/api/src/srs/service.ts` currently ships with the in-memory `FlashcardStore` wired in `createApp`; a Drizzle/Postgres-backed `FlashcardStore` and `POST /api/books/import` persistence into `book_tale_uploads` remain ready to connect once a live Postgres instance is used.
2. **Search embedding caching:** `GET /api/search` currently embeds the 33-book catalog per request (`p50 ~186ms` in local load test). Caching catalog vectors will raise throughput substantially.
3. **Browser E2E execution:** Playwright specs are written (`e2e/smoke.spec.ts`, `e2e/a11y.spec.ts`), but Chromium browser binaries were not downloaded in this sandbox.
4. **Bundle optimization:** `workspace-*.js` grew from `770.74 kB` (`234.42 kB` gzip) to `920.16 kB` (`283.52 kB` gzip) primarily from adding Dexie, TanStack Query, Zustand, and new modal/palette UI. `KnowledgeGraphView` (`247.41 kB`) and `FlashcardsView` (`31.31 kB`) are lazy-loaded.
5. **Pronunciation glossary sync to backend:** `useVoiceSettingsStore` stores custom glossary entries per user scope locally; wiring them through the voice WebSocket/REST payloads is a small follow-up.
6. **Git commits:** `.git/` is read-only inside the sandbox; commit atomically outside the sandbox.
