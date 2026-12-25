# PR #4 Fixup & Merge Plan (for Codex)

## Planning review

The user approved implementation, verification, review, merge, and push on the existing plan. No further product questions are pending.

### Settled implementation decisions

- Use external PostgreSQL via `MEMORY_DATABASE_URL` for restart recovery on Render. Live memory refuses startup without it. Demo mode can use the same database, with an explicitly ephemeral fallback when it is absent.
- Persist operation UUIDs and document IDs before asynchronous Hindsight submission. Keep the public approval status pending until confirmed completion. A failed operation is explicitly retryable. Missing accepted operations remain unresolved.
- Count completed saved-debate records in the durable ledger, never extracted facts. Count failures return 502, preserving `memoryCount: number` on successful responses.
- The retain endpoint accepts `Idempotency-Key` carrying a stable journal-entry identity. Repeating that identity with the same payload deduplicates the save. Legacy calls without a key represent separate saves. Phase 2 caller wiring is deferred.
- Reader retain returns 202 after database acceptance, without waiting for extraction. Group approval returns 202/pending until the worker completes it. Queue entries expose `processing: pending | failed | blocked` when applicable.
- Keep Phase 2 ownership boundaries. Extract HTTP application creation into `app.ts` for route tests, leaving startup in `index.ts`. Add dedicated store, workflow, and regression test modules.
- Serialize deletion and block saves while clearing, including automatic restart recovery of interrupted deletion. Failed or partial extraction cannot appear in recall before completion.
- Review against `origin/main`, then commit, merge, push, and remove only merged local task branches.

### Agreed behavior

**Approve only after processing succeeds.** The user chose completed processing as the approval boundary. Keep the item pending until Hindsight reports successful completion. Failed processing remains retryable. A timeout leaves the outcome unresolved, so reconcile the existing operation before submitting another job. Invoke the approval callback and invalidate the digest only after confirmed completion.

**Count saved debates.** The user chose saved debates as the unit for `memoryCount`. Each successfully saved debate contributes one entry regardless of how many facts Hindsight extracts. Repeating a save request after a network failure must not count that same save twice. Stable save identity and compatibility with the current retain request are under investigation. The existing journal entry ID is a candidate for future caller integration.

**Recover pending approvals after restart.** The user chose automatic recovery. Persist nominations, decisions, and operation identifiers before submitting work, then reconcile outstanding jobs on startup. Pending work must survive process restarts. The deployment storage must preserve those records across its supported restart lifecycle. PostgreSQL is the selected durable storage.

### Proposed recovery design

- Store the nomination, internal processing state, stable document identity, and operation identity together. Keep public status pending while processing. Serialize competing decisions for the same item.
- On startup, reload unresolved items and check their existing Hindsight operations. Missing or timed-out operation status remains unresolved until reconciled.
- Persist successful completion before publishing approval. Make completion callbacks safe to repeat across recovery, and invalidate the digest after completion. Persist rejected items too.
- Add restart tests for crashes before submission, after submission but before acknowledgement, and after Hindsight completion but before local approval is recorded.
- For saved-debate counts, the existing journal entry ID can identify one saved debate. A proposed idempotency header could carry it without changing the shared request type. Caller wiring is deferred to Phase 2. API and ledger integration are covered here. A document total alone does not establish successful processing.

### Workflow

The user identified `/ask-matt` as the installed AI Hero workflow router. Its proposed route for this task is a documented requirements interview, followed by `/implement` after approval, including regression tests and `/code-review`. The existing fixup brief remains the planning record. Repository setup for the full AI Hero engineering flow remains to be verified before that flow is invoked.

### Findings to reconcile before implementation

The local snapshots match the supplied references, with `main` at `d5daea4` and `pr-4` at `df1836f`. These findings qualify the proposed steps below.

- Hindsight asynchronous retain returns an operation acknowledgement before processing finishes. Approval timing and digest invalidation must follow the chosen completion semantics. Stable operation IDs can support retry handling where the deployed API version supports them. [Retain API](https://hindsight.ai/oss/developer/api/retain) · [Operations API](https://hindsight.ai/oss/developer/api/operations)
- Moving the approval mutation after `await` also requires protection against simultaneous approve/approve and approve/reject requests. Add tests for both races and assert that the approval callback runs once.
- The current fetch calls already receive abort signals. Audit propagation and timeout coverage instead of treating fetch cancellation as entirely absent.
- Phase 2 requires `memoryCount: number` and a `thesis` input. Changing either needs coordination with that plan. Hindsight statistics distinguish extracted nodes from documents, so choose the intended count before using an endpoint.
- Preserve book attribution from explicit stored metadata. Arbitrary context text and document identifiers do not establish book identity.
- Once group tensions enter the digest prompt, reflection must finish before digest generation. The two operations have a data dependency.
- Expand the error status type for the proposed 429, 502, and 503 responses, and make the safe logger accessible to route handlers.

**PR:** https://github.com/chvnagarjunababu14-boop/Socratic-BookTale/pull/4 (`kondiparthirajesh7-cmyk`, branch `feat/phase3-hindsight-memory`, commit `df1836f`, already fetched locally as `pr-4`)  
**Base:** `main` (`d5daea4`)  
**Changed files in PR #4:** `apps/api/src/memory.ts`, `apps/api/src/memory.test.ts`, `apps/api/src/index.ts`, `package.json`  
**No-conflict boundary:** Do **NOT** edit `packages/shared/src/index.ts` or `apps/api/src/debate.ts` (those belong to Diva's upcoming Phase 2 PR, `docs/diva_phase2_plan.md`).

> **Hard rules**
> - Never read, print, log, or commit `.env`, `SARVAM_API_KEY`, `HINDSIGHT_API_KEY`, raw `book_tale_owner` cookies, raw `inviteCode`s, or debate transcripts.
> - Keep `sarvam_test.py` untracked (never `git add -A` or `git add .`).
> - Log error class (`error.name`) only in memory catch blocks — never `error.message` if it might include URLs, bodies, or credentials.
> - Shell is **Windows PowerShell 5.1** (use `;` and check `$LASTEXITCODE`, never `&&`).

---

## Step 1 — Create a working branch from `pr-4`

```powershell
git status
git fetch origin main pull/4/head:pr-4
git checkout -B fix/pr4-phase3-memory pr-4
```

Verify baseline before editing:
```powershell
npm test
npm run build
```

---

## Step 2 — Fix all bugs in `apps/api/src/memory.ts`

1. **`reviewGroupMemory` (`memory.ts:623-641`) — do NOT commit `"approved"` if `adapter.retain()` fails**
   - Currently sets `item.status = decision` *before* `await adapter.retain(...)`, swallows retain errors, still invokes `onApproved?.(groupHash, bookId)`, and returns `200 { status: "approved" }` (permanently locking retries with `409`).
   - Fix:
     - For `decision === "approved"`: if `adapter.mode === "off"`, throw `new GroupMemoryError("Group memory is disabled.", 503)` (do not mutate queue).
     - Submit the retain operation and track its completion. A successful asynchronous submission alone must leave the item pending. If processing fails, throw `new GroupMemoryError("Unable to store group memory right now.", 502)` and keep the item retryable.
     - Only after Hindsight confirms processing succeeded, flip `item.status = "approved"` and invoke `onApproved?.(groupHash, bookId)`. Protect this transition against concurrent approve/approve and approve/reject requests. On timeout, reconcile the tracked operation before retrying ingestion.
     - For `decision === "rejected"`: if `adapter.mode === "off"`, reject with `503` (or decide consistently — keep queue read-only when memory is off).

2. **Hindsight REST payloads in `createHindsightAdapter` (`memory.ts:326`, `342`)**
   - In `recall` (`memory.ts:342`): Hindsight `POST /v1/default/banks/{bank_id}/memories/recall` expects `max_tokens` (and optionally `budget`), **not** `limit`. Replace `limit` with an appropriate `max_tokens` budget (e.g. `Math.max(256, Math.min(2048, limit * 160))`) and still slice returned results to `limit`.
   - In `retain` (`memory.ts:326`): asynchronous submission can keep extraction off the request path. For group approval, track the returned operation and wait for confirmed completion before approving. Keep submission acceptance and processing completion distinct in the adapter contract. Confirm deployed support for stable operation IDs before relying on them for retries.
   - Pass an actual `AbortController` timeout signal into `fetch(...)` so timed-out requests are **aborted** (not just abandoned via `Promise.race` in `withTimeout` at `memory.ts:126-143`).

3. **`recallReaderMemory` (`memory.ts:444`) — stop misattributing cross-book memories**
   - Currently maps every recalled memory to `{ bookId, text }` using the *current query's* `bookId` and drops `bookTitle`.
   - Fix: update `MemoryAdapter.recall` (or add a structured return / metadata field) to preserve stored `{ id?, text, metadata?: { bookId?, bookTitle? } }` from both `inMemoryAdapter` and `hindsightAdapter` (reading `metadata` / `context` / `document_id` if present).
   - Map `ReaderMemory` using the **stored memory's** `bookId` and `bookTitle` (omit `bookId`/`bookTitle` if unavailable rather than substituting the caller's current `bookId`).

4. **`reflectReaderJourney` (`memory.ts:488-524`) — avoid hardcoded `memoryCount: 0` in live mode**
   - Implement a count of successfully saved debates for the reader's bank. A single saved debate can yield several extracted facts, so fact/node totals do not satisfy the chosen count semantics.
   - Verify that a document count corresponds to one saved debate per document, including retries and any legacy records, before using it. Preserve the numeric Phase 2 contract unless a change is coordinated. Use zero only for a confirmed empty collection; an unavailable count returns 502.

5. **`inMemoryAdapter.recall` (`memory.ts:224-232`) — filter out `score === 0` entries**
   - Currently returns recent entries up to `limit` even when query overlap is zero, violating the repo's `selectPassages` standard (`apps/api/src/uploads.ts:290-325`).
   - Fix: filter `ranked.filter((entry) => entry.score > 0)` before `.slice(0, limit)`. (For `reflectGroupTensions` demo fallback, use a broad query or explicit top-recent helper instead of polluting general `recall`.)

6. **`nominateGroupMemory` (`memory.ts:574-579`) — reject `> 280` chars instead of silently truncating**
   - If `distilledArgument.trim().length > 280`, throw `new GroupMemoryError("Distilled argument must be 280 characters or fewer.", 400)`.
   - If `counterQuestion && counterQuestion.trim().length > 200`, throw `400`.
   - Also reject nominations when `adapter.mode === "off"` (or validate mode in the route before mutating `defaultGroupQueue`).
   - Return a shallow clone `{ ...item }` instead of the live mutable reference in `defaultGroupQueue`.

7. **Bound in-memory maps (`memory.ts:203`, `552`)**
   - Cap `inMemoryAdapter.banks` total keys (e.g. `MAX_BANKS = 500`, evicting oldest key) in addition to per-bank entry cap (`100`).
   - Cap `defaultGroupQueue` total group keys (e.g. `MAX_GROUP_KEYS = 500`) and items per group key (e.g. `MAX_QUEUE_ITEMS_PER_GROUP = 100`, rejecting with `429` or evicting oldest resolved item when full).
   - The approved restart requirement supersedes an exclusively in-memory queue. Introduce durable queue storage while retaining bounded in-memory caches. Preserve unresolved records when enforcing caps; reject new work when necessary instead of silently discarding pending operations.

8. **`clearReaderMemory` (`memory.ts:537-543`) — catch & log error class only**
   - Wrap `await adapter.clear(bankId)` in `try/catch`, call `logMemoryError("reader-clear", error)`, and throw `new GroupMemoryError("Unable to clear reader memory right now.", 502)`.

9. **`reflectGroupTensions` (`memory.ts:682-705`) — use `adapter.reflect` in live mode (or rename)**
   - Spec (`docs/ideas/group-book-memory.md`, `hindsight_memory_plan.md`) calls for `reflect` on group tensions.
   - In `live` mode, call `adapter.reflect(...)` under timeout and extract concise tension bullets (<= 2 items, <= 200 chars each). In `demo` mode, return top approved items deterministically from `inMemoryAdapter`.

10. **Cleanups while in `memory.ts` (keep minimal — don't over-refactor):**
    - Hash the API key (SHA-256) in `getMemoryAdapter` cache key instead of `"auth" | "noauth"` (`memory.ts:387`).
    - Remove unused `thesis` requirement if not used, or include a short thesis line in `formatRetainedStance`.
    - Optionally reuse `STOPWORDS`/`tokenize` from a small shared helper or match `uploads.ts` stopwords.
    - Make `withTimeout` accept an `AbortSignal` / create an internal `AbortController` and abort on timeout + parent abort.

---

## Step 3 — Fix routes in `apps/api/src/index.ts`

1. **`POST /api/debate` — wire Phase-3 schema + parallel recall (leave `debate()` call compatible until Diva's Phase 2 PR lands)**
   - Add optional `useMemory: z.boolean().optional()` and `groupCode: z.string().trim().min(1).max(128).optional()` to the debate request Zod schema.
   - When `config.hindsightMode !== "off"` and `parsed.data.useMemory !== false`, extract the latest user message as query and call `recallReaderMemory` (+ `recallGroupMemory` when `book.source === "sample"` and `groupCode` is provided) in parallel with `Promise.all` under the 2.5s budget using the request's `AbortController` `signal`.
   - Keep a clear `TODO(phase-2)` comment where `readerMemories` / `groupMemories` will be passed into `debate(...)` and returned as `recalledMemories` / `groupMemories` once Diva's Phase 2 PR merges (do **not** edit `debate.ts` or `packages/shared/src/index.ts`).

2. **`POST /api/memory/retain` (`index.ts:166`) — make truly non-blocking fire-and-forget**
   - Validate request body with Zod (also reject empty `messages` or zero user turns + empty `recapNote` cleanly if nothing to retain).
   - If `config.hindsightMode === "off"`, return `202 { saved: false, reason: "off" }` (or `{ saved: false }`).
   - If nothing retainable (no user turns and no `recapNote`), return `202 { saved: false }`.
   - Otherwise trigger `void retainDebateMemory(...).catch((err) => logMemoryError("retain-bg", err))` **without** `await`ing it, and immediately return `202 { accepted: true }` (or `{ saved: true }` if matching `rajesh_phase3_plan.md` — check exact response shape expected by callers; `{ saved: true, queued: true }` stays backwards-compatible).

3. **`POST /api/groups/nominate` (`index.ts:180-182`) — strict payload caps & mode check**
   - Tighten Zod: `distilledArgument: z.string().trim().min(1).max(280)` and `counterQuestion: z.string().trim().max(200).optional()`.
   - Return `503` (not silent mutation) when `config.hindsightMode === "off"`.
   - Consider `inviteCode: z.string().trim().min(4).max(128)` (confirm `"demo-club"` is >= 4 chars — yes, 9 chars).

4. **`POST /api/groups/:bookId/review` (`index.ts:213-228`)**
   - Return `503` when `config.hindsightMode === "off"`.
   - Leave a clean `TODO(phase-2)` comment where `invalidateGroupDigestCache` will be passed as the `onApproved` callback once Phase 2 merges.

5. **`GET /api/groups/:bookId/digest` (`index.ts:233-244`) — fix unreachable `404` & remove scope-creep field**
   - Look up `const book = books.find((item) => item.id === bookId);` **before** `deriveGroupBankId(groupCode, bookId)`.
   - Return `404` if unknown slug? **Careful:** uploaded PDF UUIDs must still return `400` (`"Group memory is available only for curated library books, not uploaded PDFs."`)! So check UUID / `isUpload` or check `isCuratedBookId(bookId)` first with clear distinction: UUID regex → `400`, other unknown bookId → `404`.
   - Remove the undocumented `groupTensions` field bolted onto `DigestResponse` JSON in both `POST /api/digest` and `GET /api/groups/:bookId/digest` (add a `TODO(phase-2)` to pass `groupKey` + `groupTensions` into `generateDigest()` once Diva's Phase 2 PR lands).
   - Wire request cancellation now. Once Phase 2 accepts tensions, await reflection before digest generation because the prompt depends on it.

6. **`GET /api/groups/:bookId/recall` (`index.ts:250-257`) — remove scope creep OR harden it**
   - Preferred: **remove** this undocumented route (since `POST /api/debate` is the documented read path and putting search queries in URLs leaks them to access logs).
   - If you keep it for manual QA, cap `q` with Zod (`.max(280)`) and wire `AbortController`.

7. **Wire `AbortController` / `res.on("close")` on all new async routes**
   - Match `POST /api/debate` pattern (`const controller = new AbortController(); const onClose = () => { if (!res.writableEnded) controller.abort(); }; res.on("close", onClose); ... finally { res.off("close", onClose); }`) on:
     - `POST /api/digest`
     - `GET /api/memory/reflect`
     - `GET /api/groups/:bookId/digest`
     - (`GET /api/groups/:bookId/recall` if kept)

8. **`DELETE /api/memory` (`index.ts:172-175`)**
   - Because `clearReaderMemory` now throws `GroupMemoryError(..., 502)`, the existing `error instanceof GroupMemoryError` middleware will return `502` without logging `error.message`. Verify with a test.

---

## Step 4 — Add / update regression tests in `apps/api/src/memory.test.ts`

1. Add `.unref()` to `setTimeout(resolve, 3_500)` (`memory.test.ts:114`) so Node exits immediately.
2. Add tests covering every fix:
   - `reviewGroupMemory` leaves item `"pending"` and does **not** call `onApproved` when `adapter.retain()` throws; retry succeeds once `retain()` stops throwing.
   - An accepted but still-processing retain operation leaves the item pending. Successful completion approves once. Failed processing remains retryable, and an uncertain timeout is reconciled before a new retain attempt.
   - Concurrent approve/approve and approve/reject requests cannot create duplicate ingestion, overwrite a decision, or invoke the approval callback twice.
   - `reviewGroupMemory` rejects with `503` when `adapter.mode === "off"`.
   - `createHindsightAdapter` sends `max_tokens` (not `limit`) to `/memories/recall`, sends `async: true` to `/memories`, and aborts `fetch` on timeout.
   - `recallReaderMemory` preserves the **stored** `bookId` / `bookTitle` (e.g., *On Liberty* recalled while querying *Project Hail Mary* stays tagged `on-liberty`, not `project-hail-mary`).
   - `inMemoryAdapter.recall` returns `[]` for unrelated queries (`score === 0`).
   - `nominateGroupMemory` throws `400` on `> 280` char `distilledArgument` and `> 200` char `counterQuestion` (no silent truncation) and returns a clone that cannot mutate queue state.
   - Bounded map caps on `inMemoryAdapter.banks` and `defaultGroupQueue`.
   - `clearReaderMemory` wraps adapter errors into `GroupMemoryError(..., 502)`.
   - `reflectGroupTensions` uses `adapter.reflect` in `live` mode.
   - One successfully saved debate contributes one to `memoryCount` even when it produces multiple facts. Retrying the same save leaves the count unchanged. Empty state and count-service failure are distinguishable.

---

## Step 5 — Verify, commit, merge & clean up

1. Automated checks:
   ```powershell
   npm test
   npm run build
   ```
   (Confirm all existing 28 tests + all new `memory.test.ts` tests pass and `tsc --noEmit` + Vite build pass.)

2. Live Sarvam + `HINDSIGHT_MODE=demo` smoke test (keep lean — 1–2 live calls):
   - Start server (`npm start`, ensure `.env` has `SARVAM_MODE=live`, `HINDSIGHT_MODE=demo`).
   - Confirm `GET /api/health` returns `{ status: "ok", mode: "live", memoryMode: "demo", voiceReady: false }`.
   - Test `POST /api/memory/retain` returns `202` immediately (non-blocking).
   - Test `POST /api/groups/nominate` rejects `281`-char `distilledArgument` with `400`.
   - Test `GET /api/groups/on-liberty/digest` (no extra `groupTensions` field on JSON) and UUID rejection (`400`).
   - Test `DELETE /api/memory` isolates Cookie A from Cookie B and group bank.
   - Stop any stale server before restarting if port `3001` is already bound (`task-658`).

3. Commit fixes on `fix/pr4-phase3-memory`, review `git diff origin/main --stat`, confirm `.env` and `sarvam_test.py` are NOT staged:
   ```powershell
   git status
   git add apps/api/src/memory.ts apps/api/src/memory.test.ts apps/api/src/index.ts package.json
   git commit -m "Fix PR #4 review bugs in Hindsight memory and API routes"
   ```

4. Merge into `main`, push, and clean up `pr-4`:
   ```powershell
   git checkout main
   git pull origin main
   git merge --no-ff fix/pr4-phase3-memory -m "Merge PR #4: Phase 3 Hindsight memory (with review fixes)"
   npm test
   npm run build
   git push origin main
   git branch -D pr-4 fix/pr4-phase3-memory
   ```

---

## Step 6 — Intentionally Deferred (after Diva's Phase 2 PR merges)

Once `feat/phase2-digest-recap` merges into `main`:
1. Replace the 6 local duplicate interfaces in `apps/api/src/memory.ts:10-54` with imports from `@book-tale/shared`.
2. Wire `POST /api/recap` using `recap()` from `debate.ts`.
3. Pass `invalidateGroupDigestCache` as `onApproved` in `POST /api/groups/:bookId/review`.
4. Pass `groupKey` + `groupTensions` into `generateDigest()` in `POST /api/digest` and `GET /api/groups/:bookId/digest` (await `reflectGroupTensions` before generation).
5. Pass `readerMemories` / `groupMemories` into `debate()` in `POST /api/debate` and return them on `DebateResponse`.
6. Follow with Phase 3 UI (`Debate.tsx`, `Journal.tsx`) and Phase 4 (`voiceGateway.ts`).
