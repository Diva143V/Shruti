# Phase 3 Execution Plan — Rajesh (Two-Bank Hindsight Memory & API Wiring)

**Owner:** Rajesh (Member 2 — API Server, Memory Module, Endpoints & Deployment)  
**Branch:** `feat/phase3-hindsight-memory` (branch off `main` **after Diva's Phase 2 PR merges**, or coordinate directly if running in parallel)  
**Owned files:** `apps/api/src/memory.ts` (NEW), `apps/api/src/memory.test.ts` (NEW), `apps/api/src/index.ts`, `package.json` (`test` script) *(optional UI wiring in a follow-up PR with Billi Billa)*  
**Repo:** https://github.com/chvnagarjunababu14-boop/Socratic-BookTale  
**Goal:** Ship **Phase 3** from [docs/backend-plan.md](backend-plan.md), [hindsight_memory_plan.md](../hindsight_memory_plan.md), and [docs/ideas/group-book-memory.md](ideas/group-book-memory.md): a zero-dependency two-bank **Hindsight** memory module (`off` / `demo` / `live`), private + invite-code group endpoints, and wired `POST /api/digest`, `POST /api/recap`, and `memoryMode` on `GET /api/health`.

> **Rule #1 — Always test with live Sarvam API.**  
> Confirm your local `.env` has `SARVAM_MODE=live`, your personal `SARVAM_API_KEY`, and `HINDSIGHT_MODE=demo` (no Docker needed on local dev!). Verify `/api/health` returns `"mode":"live"` and `"memoryMode":"demo"`, and never commit `.env` or log raw cookies, invite codes, keys, or transcripts.

> **Prerequisite:** Diva's Phase 2 PR (`feat/phase2-digest-recap`) supplies `MemoryMode`, `ReaderMemory`, `GroupMemoryItem`, `MemoryRetainRequest`, `MemoryReflectionResponse`, `recap()`, `invalidateGroupDigestCache()`, and memory prompt seams in `debate.ts`.

---

## Step 1 (DO THIS FIRST): Sync `main`, Check Env & Confirm Live Sarvam

```sh
git checkout main
git pull origin main
npm ci
git checkout -b feat/phase3-hindsight-memory
```

Confirm root `.env` (gitignored) contains:
```env
PORT=3001
HOST=127.0.0.1
SARVAM_MODE=live
SARVAM_API_KEY=your_personal_sarvam_api_key_here
HINDSIGHT_MODE=demo
HINDSIGHT_API_URL=https://api.hindsight.ai
HINDSIGHT_API_KEY=
```

*(Note: Self-hosted Hindsight expects an OpenAI-compatible `/v1/chat/completions` Bearer endpoint, NOT Sarvam `/v2`. Use `HINDSIGHT_MODE=demo` locally, or `HINDSIGHT_MODE=live` with a **Hindsight Cloud** key — zero code changes required to switch!)*

Verify baseline:
```sh
npm test
npm run build
```

---

## Step 2: Build Deep Module `apps/api/src/memory.ts` (Zero New Deps)

Design one clean module behind the `MemoryAdapter` seam:

### A. Bank Derivation (Privacy-First — Never Send Raw Identifiers)
- `deriveBankId(owner: string): string` → `"book-tale-" + sha256(owner).slice(0, 24)`
- `deriveGroupHash(inviteCode: string): string` → `sha256(inviteCode.trim().toLowerCase()).slice(0, 16)`
- `deriveGroupBankId(inviteCode: string, bookId: string): string`:
  - **Validate `bookId` is in the curated `books` catalog** (`apps/api/src/books.ts`)! Reject uploaded PDF UUIDs so private PDFs can never be shared via group banks.
  - Returns `"book-tale-grp-" + deriveGroupHash(inviteCode) + "-" + bookId`.

### B. Three Adapters Behind `MemoryAdapter`
```ts
export interface MemoryAdapter {
  retain(bankId: string, content: string, metadata?: Record<string, string>): Promise<void>;
  recall(bankId: string, query: string, limit: number): Promise<string[]>;
  reflect(bankId: string, query: string): Promise<string>;
  clear(bankId: string): Promise<void>;
}
```
1. **`noopAdapter`** (`HINDSIGHT_MODE=off`) — returns `[]` / `""`, zero side effects.
2. **`inMemoryAdapter`** (`HINDSIGHT_MODE=demo` & unit tests) — stores entries per `bankId`, token-overlap recall (ignoring short words), clean deterministic reflection summarizing recurring themes across stored entries, isolated `clear(bankId)`.
3. **`hindsightAdapter`** (`HINDSIGHT_MODE=live`) — thin `fetch` REST adapter against Hindsight's `/v1/default/banks/{bankId}/memories*` endpoints:
   - `Authorization: Bearer <HINDSIGHT_API_KEY>` (when set)
   - Strict timeouts: **`2,500 ms`** on `recall`, **`8,000 ms`** on `reflect`, non-blocking fire-and-forget on `retain`
   - Never throw out of `recall` into the debate turn — log error class only (no transcript/key) and fall back cleanly to `[]`!

### C. Public Functions
- **Private Reader Bank:**
  - `recallReaderMemory(owner, bookId, query, adapter?)` → returns `<= 3` `ReaderMemory[]`, each `<= 280` chars.
  - `retainDebateMemory(owner, input, adapter?)` → extracts **only `user` messages + optional `recapNote`** (never raw assistant prose, never PDF passages) and retains concisely.
  - `reflectReaderJourney(owner, adapter?)` → returns `MemoryReflectionResponse` (honest empty message if 0 memories).
  - `clearReaderMemory(owner, adapter?)` → wipes only `deriveBankId(owner)` (never touches group banks or other owners).
- **Shared Group Bank (Distilled + Opt-in/Reviewed Gate):**
  - `nominateGroupMemory(input)` → validates curated `bookId`, trims `distilledArgument` (`<= 280` chars), starts with `status: "pending"` inside an in-memory staging map keyed by `groupHash + ":" + bookId`.
  - `listGroupMemoryQueue(inviteCode, bookId)` → returns pending + approved + rejected items for that group & book.
  - `reviewGroupMemory(inviteCode, bookId, itemId, decision, adapter?)` → updates status; **ONLY when `decision === "approved"`**, calls `retain()` into `group-<groupHash>-<bookId>` and calls **`invalidateGroupDigestCache(groupHash, bookId)`**!
  - `recallGroupMemory(inviteCode, bookId, query, adapter?)` → returns `<= 3` approved `GroupMemoryItem[]` (never returns pending or rejected items!).
  - `reflectGroupTensions(inviteCode, bookId, adapter?)` → returns concise string array (`<= 2` items) of recurring approved group tensions to feed into `generateDigest()`.

---

## Step 3: Write Unit Tests (`apps/api/src/memory.test.ts`)

Add `apps/api/src/memory.test.ts` and register it in root `package.json` `"test"` script:
1. `deriveBankId` & `deriveGroupBankId` are deterministic, isolated, and never contain raw cookie or invite code.
2. `deriveGroupBankId` / `nominateGroupMemory` **rejects** non-catalog uploaded PDF UUIDs.
3. `recallReaderMemory` & `recallGroupMemory` cap at 3 items / 280 chars and return `[]` on adapter error or timeout.
4. `retainDebateMemory` retains **only user turns + `recapNote`** (assert assistant text is excluded).
5. Group staging queue **blocks `pending` and `rejected`** items from `recallGroupMemory`; **only `approved`** reaches the group bank and triggers `invalidateGroupDigestCache`.
6. `clearReaderMemory` deletes only one owner's private bank without touching another owner or any group bank.
7. `reflectReaderJourney` returns an honest empty message when no memories exist and synthesizes cleanly once entries are retained.

---

## Step 4: Wire All Phase 2 & Phase 3 HTTP Endpoints (`apps/api/src/index.ts`)

Reuse `config.hindsightMode`, `rateLimit(...)`, `AbortController`, and strict Zod validation:

| Method & Path | Rate Limit | Behavior |
| --- | --- | --- |
| `GET /api/health` | — | Return `{ status: "ok", mode, memoryMode: config.hindsightMode, voiceReady: false }` |
| `POST /api/debate` | `30/min` | Accept optional `useMemory`, `groupCode`. When `memoryMode !== "off"` & `useMemory !== false`, run `recallReaderMemory` (+ `recallGroupMemory` for curated books with `groupCode`) in parallel under 2.5s budget and pass into `debate(...)` |
| `POST /api/digest` | `15/min` | Zod `{ bookId, groupCode? }`; loads book (or owner PDF), optionally pulls `reflectGroupTensions`, returns `generateDigest(...)` |
| `POST /api/recap` | `15/min` | Zod `{ bookId, messages }`; calls `recap(book, messages, { signal })`, returns `RecapResponse` |
| `POST /api/memory/retain` | `20/min` | Zod `MemoryRetainRequest`; calls `retainDebateMemory(res.locals.owner, parsed.data)`, returns `202 { saved: true }` |
| `GET /api/memory/reflect` | `10/min` | Returns `reflectReaderJourney(res.locals.owner)` |
| `DELETE /api/memory` | `10/min` | Calls `clearReaderMemory(res.locals.owner)`, returns `{ cleared: true }` |
| `POST /api/groups/nominate` | `20/min` | Zod `GroupMemoryNominateRequest`; curated `bookId` only (`400` on PDF UUID), returns `201 GroupMemoryItem` (`pending`) |
| `GET /api/groups/:bookId/queue` | `30/min` | Reads `x-group-code` header (never log raw code!); curated `bookId` only; returns queue items |
| `POST /api/groups/:bookId/review` | `20/min` | Zod `GroupMemoryReviewRequest`; approves/rejects pending item, retains approved into group bank & invalidates group digest cache |
| `GET /api/groups/:bookId/digest` | `15/min` | Reads `x-group-code` header; curated `bookId` only; returns group-enriched `DigestResponse` |

---

## Step 5: Verify Build, Live Smoke Test & Ship PR

1. **Automated tests & build:**
   ```sh
   npm test
   npm run build
   ```
2. **End-to-end live Sarvam + Demo Hindsight verification (`SARVAM_MODE=live`, `HINDSIGHT_MODE=demo`):**
   - `GET /api/health` → `{"status":"ok","mode":"live","memoryMode":"demo","voiceReady":false}`
   - `POST /api/digest` on `on-liberty` → crisp 50–75s spoken script + `segments[]` (no page callouts)
   - `POST /api/recap` on 1 short exchange → `{ readerPosition, strongestCounterargument, openQuestion }`
   - **Private cross-book flow:** `POST /api/memory/retain` on `on-liberty` → `POST /api/debate` on `project-hail-mary` → verify `recalledMemories` contains *On Liberty* stance and live Sarvam references it cleanly!
   - **Group gate flow:** Nominate with `inviteCode: "demo-club"` as Cookie A → confirm Cookie B does **not** receive it while `pending` → approve via `/review` → confirm Cookie B receives `groupMemories` on `/api/debate` and updated `GET /api/groups/on-liberty/digest`!
   - **Privacy & isolation:** Verify `DELETE /api/memory` for Cookie A clears only Cookie A's private bank (leaving Cookie B and `demo-club` intact).
3. **Commit & push PR:**
   ```sh
   git status
   git add package.json apps/api/src/memory.ts apps/api/src/memory.test.ts apps/api/src/index.ts
   git commit -m "Phase 3: Add two-bank Hindsight memory, digest/recap routes, and group review queue"
   git push -u origin feat/phase3-hindsight-memory
   ```
   *(Double-check `.env` is NOT staged! Coordinate with Billi Billa for the `Debate.tsx` / `Journal.tsx` UI hookup once merged.)*

---

## Phase 3 Definition of Done

- [ ] `apps/api/src/memory.ts` implemented with `off` / `demo` / `live` REST adapters and zero new npm deps
- [ ] `apps/api/src/memory.test.ts` passes and is wired into `npm test`
- [ ] All HTTP routes (`health`, `debate`, `digest`, `recap`, `/api/memory/*`, `/api/groups/*`) wired & Zod-validated
- [ ] Group review gate strictly blocks `pending`/`rejected` items and rejects uploaded PDF UUIDs
- [ ] End-to-end live Sarvam + `HINDSIGHT_MODE=demo` verification passed (private cross-book recall, group gate, digest invalidation, clear isolation)
- [ ] `npm test` and `npm run build` pass cleanly
- [ ] PR opened into `main` with handoff notes for Billi Billa's UI pass (`Debate.tsx` memory pills + `Brief Me` + `Share with group`, `Journal.tsx` reflection + review queue)
