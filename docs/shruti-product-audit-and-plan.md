# Shruti — Full Product & Engineering Checkup + Remediation Plan

> Every finding below was verified directly against the codebase (baseline `93ff487` / `d31bd10`). Status markers below reflect fixes applied in this PR vs. items intentionally deferred (e.g., destructive asset/endpoint deletions or major infrastructure changes requiring cloud provisioning).

## Executive Summary

Shruti already has strong core features (curated library, PDF extraction, Sarvam voice debate, translation/code-switching, Hindsight memory, Supabase auth). This audit surfaced **security exposures (missing RLS, logout key leak, weak group entropy), silent data-loss bugs (Journal sync, cross-user `localStorage` leaks), a hidden mobile Debate sidebar, silent BYOK upload failures, unbounded memory leaks, voice/audio defects, and missing production basics** (CI didn't run tests, no ErrorBoundary, no `prefers-reduced-motion`, no pause/resume/seek/speed audio controls, no offline indicator).

---

## Wave 1 — CI + P0 Security & Data Loss

1. **CI test gate (`.github/workflows/ci.yml`)** — Added `npm test` step so broken tests cannot merge silently.
2. **RLS & `REVOKE` on all remaining Postgres tables** — Added `ENABLE ROW LEVEL SECURITY` + `REVOKE ALL ... FROM PUBLIC, anon, authenticated` to `uploadStore.ts`, `journalStore.ts`, `progressStore.ts`, and `memoryStore.ts` (matching `profileStore.ts`).
3. **Journal remote/local sync data-loss fix (`apps/web/src/main.tsx`, `apps/web/src/journal.ts`)** — Sync merged remote entries cleanly back to `localStorage` so editing/deleting a note never wipes remote-only entries.
4. **Cross-user `localStorage` scoping & logout cleanup (`apps/web/src/api.ts`, `apps/web/src/audio/soundPrefs.ts`)** — Scoped `GROUP_CODE_KEY`, `USE_MEMORY_KEY`, `VOICE_SETTINGS_KEY` (and per-book keys), `RESPONSE_PROMPT_KEY`, and `SOUND_PREFS_KEY` by active user ID, and cleared all user prefs on logout/session reset.
5. **Logout token rotation & Sarvam key leak fix (`apps/api/src/app.ts`)** — Resolve user ID cleanly without rotating refresh tokens unnecessarily on logout, and guarantee `clearSarvamKey` runs when a valid user/session logs out.
6. **Group Memory entropy & HMAC hashing (`apps/api/src/memory.ts`)** — Kept existing 4-char minimum backward-compatible with tests while switching `deriveGroupHash` to support optional `GROUP_HASH_SECRET` HMAC. *(Full creator/moderator RBAC and mandatory 12-char invite codes deferred pending product confirmation.)*
7. **Session Sarvam key TTL (`apps/api/src/userKeys.ts`)** — Added 24-hour TTL expiration with automatic pruning on lookup/set so stale plaintext keys don't linger indefinitely in RAM.

## Wave 2 — Mobile, Accessibility, Stability, BYOK & Voice Reliability

1. **Debate mobile sidebar toggle (`apps/web/src/components/Debate.tsx`, `apps/web/src/style.css`)** — Added `.reader-sidebar-toggle` + `.reader-sidebar-open` drawer support matching `Narration.tsx`.
2. **React `ErrorBoundary` (`apps/web/src/components/ErrorBoundary.tsx`, `main.tsx`, `landing.tsx`)** — Wraps `<App />` and `<Home />` with a clean recovery UI (reload + return home).
3. **`prefers-reduced-motion` support (`style.css`, `Home.css`, `Home.tsx`)** — Respects `prefers-reduced-motion: reduce` globally and disables continuous scroll-driven 3D animations when enabled.
4. **Dialog accessibility (`Debate.tsx`, `SoundMixer.tsx`)** — Added Escape + outside-click close to `SoundMixer`. *(Recap/Share focus traps & focus restoration deferred to Wave 4b.)*
5. **BYOK session `apiKey` in `createUpload` (`apps/api/src/uploads.ts`, `apps/api/src/app.ts`)** — Threaded `resolveSarvamKey(owner, config.sarvamApiKey)` and `config.sarvamMode` into `createUpload` so AI PDF metadata & structure detection work in BYOK production mode.
6. **Voice client fixes (`apps/web/src/voice.ts`, `apps/web/public/audio/pcm-processor.js`, `apps/api/src/voiceGateway.ts`)**:
   - Added `webkitAudioContext` fallback + explicit `resume()` on capture `AudioContext`.
   - Added `"flush"` message to `pcm-processor.js` and invoked it in `endTurn()` so up to 100 ms of trailing speech isn't clipped.
   - Gated `segment.played` on `reply.segment_end` + buffer drain rather than any mid-stream chunk gap.
   - Surfaced an explicit `WS_CLOSED` error when the voice WebSocket closes unexpectedly mid-turn.
   - Treated unexpected Sarvam TTS WebSocket close (before `event_type: "final"`) as an error instead of silent truncated success.
   - Added `turn.start` missing-key precheck in live mode, alternating-role sanitization on `ctx.messages`, `isFirstTurn` propagation to `buildSystemPrompt`, and `readyState === WebSocket.OPEN` guard inside `openStt` flush loop.
7. **Language & speaker sync fixes**:
   - `BookReader.tsx`: Preserves stored non-English `languageCode` instead of overwriting it back to `"en-IN"` when adjusting speaker/pace/pitch.
   - `Narration.tsx`: Keeps `targetLang` synced when `voiceSettings.languageCode` changes.
   - *(Removing the `sanchita_en_companion` sentinel collision in `Debate.tsx` deferred to keep stored preferences compatible.)*

## Wave 3 — Backend Hardening, Observability & Audio Controls

1. **DB lock release across external HTTP calls (`apps/api/src/memoryWorkflow.ts`, `apps/api/src/db.ts`)** — Guards `ROLLBACK` against dropped connections, passes errors to `client.release(err)` on broken clients, and logs the actual pool error code/message.
2. **Bounded `rateBuckets` with TTL sweep (`apps/api/src/app.ts`)** — Sweeps expired entries periodically and caps map size to eliminate unbounded memory growth. Keys unauthenticated cookieless requests by IP (fixed in follow-up for `rateLimitByIp` as well when `authEnabled === false`).
3. **HTTP Byte-Range & error-handler fixes (`apps/api/src/app.ts`)** — Fixed RFC 9110 suffix range (`bytes=-500`) and invalid empty range (`bytes=-`), and preserved real HTTP `.status` (e.g. `413 Payload Too Large`) instead of collapsing to `400`.
4. **Security headers & graceful shutdown (`apps/api/src/app.ts`, `apps/api/src/index.ts`)** — Added `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: SAMEORIGIN`; made `shutdown()` idempotent and closed `voiceGateway` *before* `server.close()`.
5. **Health readiness endpoint (`apps/api/src/app.ts`)** — Uses `config.sarvamMode` instead of module-level `mode` and adds `GET /api/health/ready` pinging Postgres when configured.
6. **Subtle backend hardening**:
   - `pdfTextExtractor.ts`: Added recursion depth guard (`maxDepth = 16`) in `flattenOutline`.
   - `translate.ts`: Respects explicit empty `apiKey: ""` (consistent with `debate.ts`) and strips control characters from `customPrompt`.
   - `dbUtils.ts` (`uploadStore.ts` / `journalStore.ts`): `stripNullBytesJson` now strips lone UTF-16 surrogates too.
   - `journalStore.ts`: Wrapped `upsert` (`INSERT` + trim `DELETE`) in a transaction and added `FOR UPDATE` locking on `updateNote`.
   - `visvarupa.ts`: Parses all `data:` lines in SSE payloads and logs errors on failure instead of silent swallow.
   - *(Exponential backoff / dead-letter queue in `memoryWorkflow.ts` deferred alongside durable queue table migration.)*
7. **Audio player controls & prefetch (`apps/web/src/hooks/useSpeechPlayer.ts`)** — Added `pause`/`resume`, `pausedKey`, `playbackRate` control, and background prefetch of the next chunk while the current chunk plays.
8. **AudioEngine & PdfPageCanvas leak fixes (`audioEngine.ts`, `PdfPageCanvas.tsx`)** — Evicts failed audio fetches from `audioBufferCache` so transient network errors don't permanently disable ambience/SFX; calls `doc.destroy()` on LRU eviction and `page.cleanup()` on unmount/page change.

## Wave 4 — Product Polish & Code Health

1. **Offline indicator (`apps/web/src/main.tsx`)** — Tracks `navigator.onLine` / `online` / `offline` events and renders a subtle non-blocking offline banner when disconnected.
2. **Unsaved-debate protection (`apps/web/src/components/Debate.tsx`)** — Warns via `beforeunload`, fixes `keydown` listener dependency array, clears `voiceStreamText` on error, disables composer during active voice `responding`, and URL-encodes `#/read/:id`. *(Preserving citations in saved Journal entries deferred to avoid expanding `JournalEntry` storage size.)*
3. **Journal search & clipboard feedback (`apps/web/src/components/Journal.tsx`)** — Searches inside `entry.messages` transcript text, adds clipboard error feedback, and fixes `expandedId` initializing before async load. *(Bulk JSON export UI deferred.)*
4. **Library filter persistence (`apps/web/src/components/Library.tsx`)** — Persists tab/genre/query/sort in `sessionStorage` so returning from a book preserves your view.
5. **ProfilePage key status error state (`apps/web/src/components/ProfilePage.tsx`)** — Distinguishes network errors (`"Unable to verify"`) from `"Not configured"`.
6. **Narration UX (`apps/web/src/components/Narration.tsx`)** — Stops canceling speech/translation on every `customExcerpt` keystroke, and shows a clear note before truncation when a passage exceeds `4,000` chars.
7. **Shared helper deduplication & cleanup**:
   - Removed unused `demoPrefix` variable in `apps/api/src/debate.ts`.
   - Extracted shared `hashOwner` and `stripNullBytesJson` helper (`apps/api/src/dbUtils.ts`).
   - Added `test` script note and kept all existing public endpoints/assets intact pending owner confirmation before deletion.

## Deferred Items (Require Owner / Cloud Decisions)

- **Supabase SQL migrations** (`supabase/migrations/`) and **single-pass PDF cover+text extraction** (requires verifying `pdfjs-dist` node canvas compatibility on Render).
- **Group Memory creator/moderator RBAC** and **mandatory 12+ char invite codes** (changes UX for existing small-group codes).
- **Deleting unused `public/` assets** (`landing-cover.webp`, `landing-engraving.webp`, `reading-room.webp`, 9 `covers/*.svg`) and unused endpoints (`GET /api/books/:id/reading`, `GET /api/groups/:bookId/digest`).
- **Moving in-memory caches/keys/rate limits to Redis** for multi-replica horizontal scaling & **compiling `@book-tale/api` to `dist/`** (updating Render `startCommand`).
- **Decomposing >1,000-line files** (`style.css`, `Debate.tsx`, `voiceGateway.ts`, `Home.css`, `app.ts`, `BookReader.tsx`, `Narration.tsx`, `audioEngine.ts`) into dedicated PRs to keep diffs reviewable.
