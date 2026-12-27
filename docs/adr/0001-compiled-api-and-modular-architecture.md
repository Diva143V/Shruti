# ADR 0001: Compiled API Build, Deep-Module Backend Refactor & Zero-Dep Core Infrastructure

- **Status:** Accepted
- **Date:** 2026-12-27

## Context

Shruti (`@book-tale/api`) previously executed TypeScript directly via `tsx` in production, lacked a container build, used a hard-coded 20-file test list, stored session BYOK Sarvam keys in plaintext RAM, polled Postgres on a fixed 2s `setInterval`, and concentrated 1,334 lines of HTTP routes/middleware in `apps/api/src/app.ts`, 1,470 lines of catalog data in `apps/api/src/books.ts`, and 634 lines of shared contracts in `packages/shared/src/index.ts`.

## Decision

1. **Compiled production artifacts (`dist/`):** Add `packages/shared/tsconfig.build.json` and `apps/api/tsconfig.build.json` (`NodeNext` ESM) and run `node dist/index.js` in production (`render.yaml` and multi-stage `Dockerfile`), while keeping `--conditions=development` for `tsx watch` dev and tests.
2. **Cross-platform glob test discovery:** Replace the hard-coded list in `package.json` with `scripts/run-tests.mjs`.
3. **Deep-module backend decomposition:** Split `packages/shared/src/index.ts` by domain, split `apps/api/src/books.ts` into `apps/api/src/catalog/{data/*,index.ts}` with O(1) `Map` indexes, and split `apps/api/src/app.ts` into `middleware/*` and `routes/*` while keeping backwards-compatible barrels.
4. **Zero-dependency core hardening:** Implement AES-256-GCM `KeyVault` (via `node:crypto`), bounded LRU `CacheStore`, structured JSON `logger` with secret redaction, Prometheus `/api/metrics` (gated by `METRICS_TOKEN`), OpenAPI 3.1 `/api/openapi.json`, `promptGuard` untrusted-content sanitizer, versioned SQL migrations (`apps/api/src/db/migrations/` + `migrator.ts`) with RLS + `REVOKE ALL` on every table, and adaptive exponential backoff + jitter in `memoryWorkflow.ts`.
5. **External package adoption deferred until registry access:** Biome, Husky, Vitest, Drizzle ORM, `pg-boss`, `ioredis`, TanStack Query/Router, Zustand, Playwright, `@axe-core/playwright`, `tesseract.js`, `mammoth`, `ts-fsrs`, and `@xyflow/react` remain queued for follow-up once npm registry access is available.

## Consequences

- Production cold starts avoid `tsx` runtime transpilation overhead.
- No plaintext BYOK Sarvam keys rest in process memory.
- Existing 156 tests remain backwards-compatible while new modules have dedicated unit/integration tests.
- All remaining monoliths (`voiceGateway.ts`, `Debate.tsx`, `BookReader.tsx`, `Narration.tsx`, `audioEngine.ts`, `style.css`) remain cleanly scoped for subsequent Phase 1 slices.
