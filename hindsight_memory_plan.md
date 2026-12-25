# Implementation Plan: Hindsight Personal & Group Book-Club Socratic Memory

## Goal Description

Integrate **Hindsight** (`@vectorize-io/hindsight-client` — `retain`, `recall`, `reflect`) into **Book Tale** using **two strictly separated memory banks**:

1. **Private Reader Bank (`reader-<ownerHash>`):** Isolated per `book_tale_owner` cookie so the AI remembers **each reader's own past arguments, stances, and open tensions across books**:
   - **`recall` (during a debate):** Surface real cross-book tension *(e.g., “On **On Liberty**, you opposed overriding autonomy for the majority — now on **Project Hail Mary**, you're defending it for survival. What changed?”)*.
   - **`retain` (after saving/ending a debate):** Store concise personal commitments, objections, and unresolved questions.
   - **`reflect` (inside the Debate Journal):** Synthesize **“How your thinking has shifted”** across every book the reader has debated.

2. **Shared Group / Book-Club Bank (`group-<groupHash>-<bookId>`):** Opt-in, **invite-code-scoped** collective memory so a trusted group (book club, classroom, or team) can **train a curated book's debate partner and spoken narration digest together** — see [docs/ideas/group-book-memory.md](docs/ideas/group-book-memory.md):
   - **Distilled + opt-in/reviewed ingestion only:** Members nominate a strong objection (*"Share with group"*); personal details are stripped and the distilled claim enters a pending review queue. Only **approved** items are retained into `group-<groupHash>-<bookId>`. Never auto-ingest raw chat logs, never share uploaded PDFs, and never create a global unmoderated public pool.
   - **`recall` (during a debate):** Surface recurring approved group objections (*"In your group's On Liberty debates, readers pushed back on algorithmic misinformation — where does your objection differ?"*).
   - **`reflect` (inside the 60–90s Narration Digest):** Feed top shared group tensions into `generateDigest()` / `buildDigestPrompt()` so the **Brief Me** spoken digest evolves as the club debates the book.

---

## Key Research Findings & Constraints

> [!WARNING]
> **1. Docker is NOT installed on this machine.**  
> Self-hosting Hindsight locally requires Docker (`ghcr.io/vectorize-io/hindsight:latest`, ports `8888`/`9999`). Without Docker Desktop, live Hindsight requires **Hindsight Cloud** (`https://api.hindsight.ai` + `HINDSIGHT_API_KEY`).

> [!IMPORTANT]
> **2. Hindsight cannot directly call Sarvam's `/v2/chat/completions`.**  
> Self-hosted Hindsight expects an OpenAI-compatible `/v1/chat/completions` endpoint with `Authorization: Bearer` (`HINDSIGHT_API_LLM_BASE_URL`), whereas Sarvam uses **`/v2/chat/completions`** and **`api-subscription-key`**. Using Hindsight Cloud handles Hindsight's internal extraction LLM automatically; self-hosting requires a separate OpenAI-compatible key (e.g. OpenAI / OpenRouter / Ollama) or a tiny header-translating proxy.

> [!NOTE]
> **3. Keep Reader Memory strictly separated from Book Evidence.**  
> Memory items recalled from Hindsight represent **what the *reader* previously argued** — never proof of what a book says. Injecting them in a separate `"Reader memory (untrusted past stances)"` block ensures `apps/api/src/grounding.ts` continues validating book quotes & PDF page numbers exclusively against `SourcePassage[]` and `BookEvidenceRecord[]`.

> [!NOTE]
> **4. Optional & zero-crash by design.**  
> Like `SARVAM_MODE`, Hindsight is controlled by `HINDSIGHT_MODE=off | demo | live` (default **`off`**). When `off`, unreachable, or slower than `2,500 ms` on `recall`, Book Tale gracefully omits memory with zero error and zero latency impact on the live Sarvam voice/text loop.

---

## Open Questions

> [!NOTE]
> Confirm your preferred setup before I start coding (defaults apply if you simply click **Proceed**):
> 1. **Deployment target for Hindsight:** *(Default)* Wire **`HINDSIGHT_MODE=off | demo | live`** with the official `@vectorize-io/hindsight-client` SDK **plus** a lightweight local in-memory `demo` adapter so we can build, unit-test, and demo cross-book Socratic callbacks immediately without Docker — then flip `HINDSIGHT_MODE=live` once you paste a **Hindsight Cloud** key (or install Docker Desktop).
> 2. **When to `retain` reader stances:** *(Default)* Retain **explicitly when saving/ending a debate** (via **Save to journal** / **Save & return to library**) plus an opt-in **"Remember my arguments"** toggle in Debate (off by default? or on by default when Hindsight is enabled? → default **on when `HINDSIGHT_MODE !== "off"`**, with a one-click **Clear memory** control in Journal).
> 3. **New dependency:** Approve adding `@vectorize-io/hindsight-client` to `apps/api/package.json` (or prefer zero extra dependencies using thin `fetch` against `/v1/default/banks/{bank_id}/memories*`?). *(Default: install `@vectorize-io/hindsight-client` — cleaner, maintained types.)*

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Web["apps/web"]
    DV["Debate.tsx<br/>Personal + Group memory chips<br/>'Share with group' nominate"]
    JV["Journal.tsx<br/>'How your thinking shifted'<br/>Group review queue + Clear memory"]
  end
  subgraph API["apps/api"]
    IX["index.ts<br/>owner cookie + group invite code<br/>/api/memory/* + /api/groups/*"]
    DB["debate.ts<br/>buildSystemPrompt() + buildDigestPrompt()<br/>readerMemories[] + groupMemories[]"]
    MM["memory.ts (NEW deep module)<br/>deriveBankId · deriveGroupBankId<br/>recall · retain · reflect · clear"]
  end
  subgraph Adapters["MemoryAdapter seam"]
    HS["HindsightClient<br/>(Cloud / Docker :8888)"]
    FK["In-memory demo/test adapter<br/>(zero infra, deterministic)"]
    NO["No-op adapter<br/>(HINDSIGHT_MODE=off)"]
  end

  DV -->|"POST /api/debate"| IX
  IX -->|"recall(readerBank + groupBank, 2.5s cap)"| MM
  MM --> HS
  MM --> FK
  MM --> NO
  MM -->|"ReaderMemory[] + GroupMemory[]"| DB
  DB -->|"recalledMemories[] / groupMemories[]"| DV
  DB -->|"reflect(groupBank) → Brief Me digest"| IX
  DV -->|"Save / Nominate distilled objection"| IX
  IX -->|"retain() personal / approve→retain() group"| MM
  JV -->|"GET /api/memory/reflect<br/>POST /api/groups/:code/approve"| IX
```

### Deep-module design (`/codebase-design`)

- **`apps/api/src/memory.ts`** owns `deriveBankId(owner)` (`"book-tale-" + sha256(owner).slice(0, 24)`) and `deriveGroupBankId(inviteCode, bookId)` (`"book-tale-grp-" + sha256(inviteCode).slice(0, 16) + "-" + bookId` — never sending raw cookies or invite codes externally), graceful timeouts (`2.5s` on `recall`, `8s` on `reflect`, fire-and-forget on `retain`), length capping (`<= 3` concise memories, `<= 280` chars each), and adapter selection (`off` / `demo` / `live`) behind a single small interface.
- **Privacy, consent & safety:**
  - Private bank retains only distilled personal arguments/takeaways — never raw audio, PDF contents, or `SARVAM_API_KEY`.
  - Shared group bank accepts **only curated catalog `bookId`s** (never private uploaded PDFs) and **only distilled, reviewed/approved nominations** — stripping personal details before promotion so no raw chat transcript or prompt injection leaks across members.
  - Both memory blocks stay **strictly separated** from `SourcePassage[]` and `BookEvidenceRecord[]`, so `apps/api/src/grounding.ts` never treats memory as book evidence.

---

## Proposed Changes

### 1. Shared Contracts (`packages/shared`)

#### [MODIFY] [index.ts](file:///d:/Projects/Websites/Book%20Tale/packages/shared/src/index.ts)
Additive, backwards-compatible types:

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
```
- Extend `HealthResponse` with optional `memoryMode?: MemoryMode;` (keeps `voiceReady: false` untouched!).
- Extend `DebateRequest` with optional `groupCode?: string;` and `DebateResponse` with optional `recalledMemories?: ReaderMemory[];` and `groupMemories?: GroupMemoryItem[];`
- Extend `DigestRequest` with optional `groupCode?: string;` so **Brief Me** digests can pull approved group tensions for that book.

---

### 2. Environment & Config

#### [MODIFY] [.env.example](file:///d:/Projects/Websites/Book%20Tale/.env.example)
Document optional Hindsight variables (never committed values):
```env
# Optional: Cross-book Socratic memory (off | demo | live)
HINDSIGHT_MODE=off
HINDSIGHT_API_URL=https://api.hindsight.ai
HINDSIGHT_API_KEY=
```

---

### 3. Memory Module & Tests (`apps/api`)

#### [MODIFY] [package.json](file:///d:/Projects/Websites/Book%20Tale/apps/api/package.json)
Add `@vectorize-io/hindsight-client` (if approved; otherwise pure `fetch` adapter).

#### [NEW] `apps/api/src/memory.ts`
- `deriveBankId(owner: string): string` → `"book-tale-" + sha256(owner).slice(0, 24)` (never exposes raw owner cookie).
- `deriveGroupBankId(inviteCode: string, bookId: string): string` → `"book-tale-grp-" + sha256(inviteCode.trim().toLowerCase()).slice(0, 16) + "-" + bookId` (curated catalog `bookId`s only; never exposes raw invite code).
- `interface MemoryAdapter`: `{ retain(bankId, content, metadata), recall(bankId, query, limit), reflect(bankId, query), clear(bankId) }`.
- 3 clean adapters:
  1. **`noopAdapter`** (`HINDSIGHT_MODE=off`)
  2. **`inMemoryAdapter`** (`HINDSIGHT_MODE=demo` and unit tests — simple token-overlap recall + clean synthesized reflection!)
  3. **`hindsightAdapter`** (`HINDSIGHT_MODE=live` using `new HindsightClient({ baseUrl, apiKey })`, with `AbortSignal.timeout` / `Promise.race` budget so Hindsight can never stall a debate turn!)
- Public interface:
  - `recallReaderMemory(owner, bookId, query, adapter?)`: returns `ReaderMemory[]` (capped at 3 concise memories, `<= 280` chars each; swallows errors cleanly and returns `[]`).
  - `retainDebateMemory(owner, input, adapter?)`: formats concise summary of *user* turns + optional `recapNote` (strips assistant text and never retains raw PDF passages) and retains asynchronously.
  - `reflectReaderJourney(owner, adapter?)`: calls `reflect` to synthesize a 2–4 sentence intellectual portrait of recurring positions, tensions, and shifts.
  - `clearReaderMemory(owner, adapter?)`: wipes that owner's private memory bank cleanly.
  - `nominateGroupMemory(input)` / `listGroupMemoryQueue(inviteCode, bookId)` / `reviewGroupMemory(inviteCode, bookId, itemId, decision, adapter?)`: manages the **distilled + opt-in/reviewed** staging queue; only `decision === "approved"` calls `retain()` into `group-<groupHash>-<bookId>`.
  - `recallGroupMemory(inviteCode, bookId, query, adapter?)`: returns up to 3 approved group objections (capped `<= 280` chars each; never throws).
  - `reflectGroupTensions(inviteCode, bookId, adapter?)`: summarizes recurring approved group tensions to enrich `generateDigest()` / **Brief Me** narration.

#### [NEW] `apps/api/src/memory.test.ts`
Unit tests via `node:test`:
- `deriveBankId` and `deriveGroupBankId` are deterministic, isolated, reject non-catalog PDF UUIDs for group banks, and never leak raw cookie/invite code.
- `recallReaderMemory` and `recallGroupMemory` cap at 3 memories, trim long entries, and return `[]` cleanly when the adapter throws or times out.
- `retainDebateMemory` includes only **user** arguments + optional `recapNote` (never raw assistant prose or book passages).
- Group staging queue blocks unreviewed/rejected items from entering `recallGroupMemory`; only **approved** distilled objections reach the group bank.
- `reflectReaderJourney` returns clean synthesis in `demo` mode and honest empty message when zero memories exist.
- `clearReaderMemory` isolates deletion to one `owner` bank without touching another owner or any group bank.

---

### 4. Prompt Integration & HTTP Routes (`apps/api`)

#### [MODIFY] [debate.ts](file:///d:/Socratic-BookTale/apps/api/src/debate.ts)
- Add optional `readerMemories?: ReaderMemory[]` and `groupMemories?: GroupMemoryItem[]` on `SystemPromptOptions` and `DebateOptions`.
- Inject **outside** `buildEvidenceInstructions(...)` as two separate clearly labeled untrusted blocks:
  - `"Reader memory (untrusted past stances from this reader's prior debates — NEVER cite as book evidence or page citations; if relevant, surface one fair contrast or continuity with what the reader argued before): [...]"`
  - `"Reading group memory (untrusted distilled objections approved by this book club — NEVER cite as book evidence or page citations; when relevant, note how others in the group pushed back and ask how this reader's view differs): [...]"`
- In `buildDigestPrompt(book, sources?, groupTensions?)`, optionally fold 1–2 distilled approved group tensions into the **60–90s Brief Me narration digest** so the briefing evolves as the group reads together (keeping plain-prose spoken pacing).
- Return `recalledMemories` and `groupMemories` on `DebateResponse` when non-empty so the UI can transparently show **what memories were used**.

#### [MODIFY] [index.ts](file:///d:/Socratic-BookTale/apps/api/src/index.ts)
- Update `GET /api/health` to include `memoryMode`.
- In `POST /api/debate`: when `memoryMode !== "off"` and `req.body.useMemory !== false`, call `recallReaderMemory(owner, book.id, latestUserQuery)` **and** (when `req.body.groupCode` is provided for a curated book) `recallGroupMemory(groupCode, book.id, latestUserQuery)` under a shared bounded 2.5s timeout.
- Add 3 owner-scoped endpoints:
  - `POST /api/memory/retain` — Zod-validated `MemoryRetainRequest`; stores reader's personal stances from a saved/completed debate.
  - `GET /api/memory/reflect` — returns `MemoryReflectionResponse` (synthesizes reader's evolving perspective across books).
  - `DELETE /api/memory` — clears only `res.locals.owner`'s private memory bank.
- Add 4 group-scoped book-club endpoints (curated catalog `bookId`s only; reject uploaded PDF UUIDs):
  - `POST /api/groups/nominate` — submits a distilled, PII-stripped objection into the group's **pending review queue** (`status: "pending"`).
  - `GET /api/groups/:bookId/queue` — lists pending + approved items for the caller's group invite code (passed via header or query, never logged raw).
  - `POST /api/groups/:bookId/review` — approves or rejects a pending nomination; **only approved items** call `retain()` into `group-<groupHash>-<bookId>` and invalidate the cached group digest.
  - `GET /api/groups/:bookId/digest` — generates/caches a group-enriched 60–90s spoken digest via `generateDigest()` using top approved group tensions.

---

### 5. Transparent UI Surfacing (`apps/web`)

#### [MODIFY] [Debate.tsx](file:///d:/Socratic-BookTale/apps/web/src/components/Debate.tsx)
- When an AI reply includes `recalledMemories?.length`, display a subtle collapsible **`From your past debates`** pill right beside the existing grounding badges — clicking expands the exact prior stance(s) recalled.
- When an AI reply includes `groupMemories?.length`, display a separate **`From your reading group`** pill showing the exact approved distilled objection(s) used.
- Add an opt-in **`Share with group`** action on strong turns / recap modal (pre-fills an editable, PII-free distilled argument field before submitting to `POST /api/groups/nominate`).
- When saving a debate via **Save** or **End debate** recap modal (and `health?.memoryMode !== "off"`), also call `POST /api/memory/retain` non-blocking for the reader's private bank.
- Add a small opt-out toggle in the composer footer when memory is active (`Memory on` / `off` for this turn) plus an optional group invite code selector.

#### [MODIFY] [Journal.tsx](file:///d:/Socratic-BookTale/apps/web/src/components/Journal.tsx)
- When `memoryMode !== "off"`, display a clean **“Your thinking across books”** reflection card at the top of the Journal:
  - **`Synthesize insights`** button → calls `GET /api/memory/reflect` and displays the cross-book reflection.
  - **`Clear memory`** button (two-step inline confirm) → calls `DELETE /api/memory` (private bank only).
  - Honest badge showing `Demo memory` vs `Hindsight live`.
- Add a lightweight **Reading Group Review Queue** panel where members entering an invite code can **Approve / Reject** pending distilled objections before they train the group's debate & **Brief Me** digest.

#### [MODIFY] [style.css](file:///d:/Projects/Websites/Book%20Tale/apps/web/src/style.css)
- Match Book Tale's warm parchment/green tokens for `.memory-badge`, `.memory-reflection-card`, and `.memory-toggle`.

---

## Verification Plan

### Automated Tests
```sh
npm test        # runs grounding, uploadTemplate, debate, AND memory unit tests
npm run build   # tsc --noEmit + Vite production build
```

### Live / Demo End-to-End Verification (`HINDSIGHT_MODE=demo`)
1. Start server with `HINDSIGHT_MODE=demo` and `SARVAM_MODE=live`.
2. **Private cross-book flow:** Debate ***On Liberty***, click **Save** to retain stance into `reader-<ownerHash>`. Open another book and challenge it from the opposite angle → confirm `recalledMemories` renders **`From your past debates`**.
3. **Group book-club flow:** Enter invite code `demo-club` in two separate browser profiles (different `book_tale_owner` cookies).
   - Profile A nominates a distilled objection on ***On Liberty*** (*"Algorithmic misinformation spreads faster than public debate can correct it."*) → verify it starts `pending` and does **not** appear in Profile B's debate yet.
   - Approve it in the review queue → confirm Profile B's next ***On Liberty*** debate surfaces **`From your reading group`** and that `GET /api/groups/on-liberty/digest` weaves the tension into the **60–90s Brief Me** digest!
4. Open **Journal** → click **`Synthesize insights`** → verify cross-book reflection renders → click **`Clear memory`** → confirm only that owner's private bank empties (group bank remains intact).

### Switching to Hindsight Cloud Later (Zero Code Changes)
```env
HINDSIGHT_MODE=live
HINDSIGHT_API_URL=https://api.hindsight.ai
HINDSIGHT_API_KEY=<your-hindsight-cloud-key>
```
Restart `npm start` — `memory.ts` automatically swaps `inMemoryAdapter` → `hindsightAdapter`.
