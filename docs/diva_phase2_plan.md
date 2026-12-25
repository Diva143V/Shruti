# Phase 2 Execution Plan — Diva (Shared Contracts, Digest Enrichment & Recap)

**Owner:** Diva (Member 3 — Debate Reasoning, Grounding & Shared Contracts)  
**Branch:** `feat/phase2-digest-recap` (branched off latest `main` at `3f81bd3` or newer)  
**Owned files:** `packages/shared/src/index.ts`, `apps/api/src/debate.ts`, `apps/api/src/debate.test.ts` *(plus `docs/` handoff notes if needed)*  
**Repo:** https://github.com/chvnagarjunababu14-boop/Socratic-BookTale  
**Goal:** Ship **Phase 2** cleanly with zero conflicts against Rajesh's Phase 3 branch: add the additive memory/digest/recap shared types, add `recap()` inside `debate.ts`, add optional `groupTensions[]` / `readerMemories[]` / `groupMemories[]` prompt seams (strictly separated from book evidence), and export `invalidateGroupDigestCache()`.

> **Rule #1 — Always test with live Sarvam API.**  
> Confirm your local `.env` has `SARVAM_MODE=live` and your personal `SARVAM_API_KEY`, `/api/health` returns `"mode":"live"`, and the UI header badge reads **Live AI** whenever testing live responses. Never commit `.env` or share your key.

> **No-conflict boundary:** Do **not** edit `apps/api/src/index.ts` or `apps/api/src/memory.ts` — Rajesh wires HTTP routes and Hindsight memory in Phase 3.

---

## Step 1 (DO THIS FIRST): Sync `main` & Confirm Live Sarvam

```sh
git checkout main
git pull origin main
npm ci
git checkout -b feat/phase2-digest-recap
```

Confirm `.env` exists at repo root (gitignored) with:
```env
SARVAM_MODE=live
SARVAM_API_KEY=your_personal_sarvam_api_key_here
PORT=3001
```

Verify baseline before editing:
```sh
npm test   # expect 28/28 passing (grounding, uploadTemplate, debate, uploads)
npm run build
```

---

## Step 2: Add Additive Shared Contracts (`packages/shared/src/index.ts`)

Keep every existing interface **backwards-compatible** (all new fields optional) and leave `HealthResponse.voiceReady: false` untouched:

1. Add new types:
   ```ts
   export type MemoryMode = "off" | "demo" | "live";

   export interface ReaderMemory {
     id?: string;
     bookId?: string;
     bookTitle?: string;
     text: string;
   }

   export interface MemoryReflectionResponse {
     mode: MemoryMode;
     text: string;
     memoryCount: number;
     generatedAt: string;
   }

   export interface MemoryRetainRequest {
     bookId: string;
     bookTitle: string;
     thesis: string;
     messages: Message[];
     recapNote?: string;
   }

   export interface GroupMemoryItem {
     id: string;
     bookId: string;
     distilledArgument: string;
     claimId?: string;
     counterQuestion?: string;
     status: "pending" | "approved" | "rejected";
     createdAt: string;
   }

   export interface GroupMemoryNominateRequest {
     inviteCode: string;
     bookId: string;
     distilledArgument: string;
     claimId?: string;
     counterQuestion?: string;
   }

   export interface GroupMemoryReviewRequest {
     inviteCode: string;
     itemId: string;
     decision: "approved" | "rejected";
   }
   ```
2. Extend existing interfaces additively:
   - `HealthResponse`: add `memoryMode?: MemoryMode;`
   - `DebateRequest`: add `useMemory?: boolean; groupCode?: string;`
   - `DebateResponse`: add `recalledMemories?: ReaderMemory[]; groupMemories?: GroupMemoryItem[];`
   - `DigestRequest`: add `groupCode?: string;`

---

## Step 3: Add `recap()` & Memory Prompt Seams (`apps/api/src/debate.ts`)

### A. Separate Untrusted Memory Blocks (Keep `grounding.ts` Sacred!)
- Extend `SystemPromptOptions` and `DebateOptions` with optional:
  - `readerMemories?: ReaderMemory[]`
  - `groupMemories?: GroupMemoryItem[]`
- In `buildSystemPrompt(...)`, inject **outside** `buildEvidenceInstructions(...)`:
  - If `readerMemories?.length` (cap 3 items, 280 chars each):
    > `"Reader memory (untrusted past stances from this reader's prior debates — NEVER cite as book evidence or page citations; if relevant, surface one fair contrast or continuity with what the reader argued before): [...]"`
  - If `groupMemories?.length` (cap 3 items, 280 chars each):
    > `"Reading group memory (untrusted distilled objections approved by this book club — NEVER cite as book evidence or page citations; when relevant, note how others in the group pushed back and ask how this reader's view differs): [...]"`
- In `debate(...)`, return `recalledMemories` and `groupMemories` on `DebateResponse` when non-empty.

### B. Group-Enriched Digest & Cache Invalidation
- Extend `DigestOptions` with optional:
  - `groupKey?: string` *(hashed `groupHash` — never pass raw invite codes!)*
  - `groupTensions?: string[]` *(top 1–2 approved distilled group tensions)*
- In `buildDigestPrompt(book, sources = [], groupTensions = [])`:
  - When `groupTensions.length > 0`, append a concise instruction to weave those recurring approved group tensions naturally into the 50–75s plain-prose spoken briefing (no markdown, no page callouts, still ending with **one** Socratic question).
- Update `digestCache` key to include `groupKey ?? "solo"` so solo and group digests never overwrite each other.
- Export:
  ```ts
  export function invalidateGroupDigestCache(groupKey: string, bookId: string): void
  ```
  (Deletes any cached entries whose key starts with `${bookId}:` and ends with `:${groupKey}` so Rajesh's review approval endpoint immediately refreshes the group's **Brief Me** digest.)

### C. Implement `recap()`
Add and export:
```ts
export interface RecapOptions {
  mode?: "demo" | "live";
  callModel?: (systemPrompt: string, messages: Message[]) => Promise<string>;
  signal?: AbortSignal;
}

export async function recap(
  book: Book,
  messages: Message[],
  options: RecapOptions = {}
): Promise<RecapResponse>
```
- **In `demo` mode:** Return a deterministic, transcript-grounded `RecapResponse` (`readerPosition` summarizing the user's last turn, `strongestCounterargument` from `book.thesis`, `openQuestion` ending in `?`).
- **In `live` mode:**
  - Call `callChatModel` with `maxTokens: 300`, `temperature: 0.3`, optional `signal`.
  - Instruct the model to return **only valid JSON**: `{"readerPosition":"...","strongestCounterargument":"...","openQuestion":"..."}` — grounded strictly in the provided transcript (no invented claims, no flattery).
  - Validate with `zod` (strip optional ```json fences). On malformed JSON, fall back cleanly to the deterministic summary rather than failing the request.

---

## Step 4: Write Unit Tests (`apps/api/src/debate.test.ts`)

Add tests covering:
1. `buildSystemPrompt` keeps `readerMemories` and `groupMemories` in separate untrusted blocks **outside** book evidence and respects caps (`<= 3`, `<= 280` chars).
2. `debate()` echoes `recalledMemories` / `groupMemories` on `DebateResponse` when passed.
3. `buildDigestPrompt` weaves `groupTensions` cleanly without breaking spoken plain-prose rules.
4. `invalidateGroupDigestCache(groupKey, bookId)` evicts only that group/book entry without affecting solo or other groups' digests.
5. `recap()` works in `demo` mode, parses valid fenced JSON in `live` mode (with injected `callModel`), and falls back cleanly on malformed JSON.

---

## Step 5: Verify Build, Smoke-Test Live & Open PR

1. Run full automated suite:
   ```sh
   npm test
   npm run build
   ```
2. Run a **quick live Sarvam smoke test** (2 calls max) using your `.env` key:
   ```powershell
   node --import tsx --env-file=.env -e "
   import { books } from './apps/api/src/books.ts';
   import { recap, generateDigest } from './apps/api/src/debate.ts';
   const b = books.find(x => x.id === 'on-liberty');
   const msgs = [
     { role: 'user', content: 'Online misinformation causes real harm, so speech needs stricter rules.' },
     { role: 'assistant', content: 'Mill worries suppressing falsehoods weakens judgment. When does false speech cross into direct injury?' },
     { role: 'user', content: 'When algorithms amplify it faster than debate can answer.' },
   ];
   console.log('RECAP:', await recap(b, msgs, { mode: 'live' }));
   console.log('GROUP_DIGEST:', (await generateDigest(b, [], { mode: 'live', groupKey: 'grp-qa', groupTensions: ['Readers argue algorithmic amplification breaks Mill\'s slow-debate assumption.'] })).script);
   "
   ```
3. Commit & push your branch and open a PR into `main`:
   ```sh
   git status
   git add packages/shared/src/index.ts apps/api/src/debate.ts apps/api/src/debate.test.ts
   git commit -m "Phase 2: Add shared memory types, recap(), and group-enriched digest seams"
   git push -u origin feat/phase2-digest-recap
   ```
   *(Confirm `.env` is NOT staged!)*

---

## Phase 2 Definition of Done

- [ ] Shared types added additively in `packages/shared/src/index.ts` (`voiceReady: false` preserved)
- [ ] `debate()` / `buildSystemPrompt()` accept `readerMemories` and `groupMemories` strictly outside book evidence
- [ ] `generateDigest()` supports `groupKey` + `groupTensions` and exports `invalidateGroupDigestCache()`
- [ ] `recap()` implemented with `zod` validation, `maxTokens: 300`, and safe fallback
- [ ] All unit tests (`npm test`) and `npm run build` pass cleanly
- [ ] Live Sarvam `recap()` + group-enriched `generateDigest()` verified locally (record credit usage!)
- [ ] PR opened into `main` so Rajesh can merge/rebase Phase 3 straight on top
