# Day 1 Debate Grounding & Shared Contract Notes (Diva → Billi Billa & Rajesh)

## 1. Problem Framing (`/idea-refine`)

**Problem Statement:** How might we make Socratic Book Tale's debate partner consistently fair, sharp, voice-ready, and strictly grounded in the selected book or uploaded PDF—without breaking existing HTTP text debates or over-building before Day 2 voice integration?

**Recommended Direction:** Harden the single existing debate seam (`apps/api/src/debate.ts`), elevate **one** pilot nonfiction book (*On Liberty*) into a structured, paraphrase-based book card inside `apps/api/src/books.ts`, and ship **strictly additive** Day 2 voice/recap contracts in `packages/shared/src/index.ts`. Defer edition-specific page scanning, vector embeddings, and multi-book prompt pipelines until real live `sarvam-105b-conversations` transcripts prove they are needed.

### Key Assumptions to Validate Live (Once `.env` Has `SARVAM_API_KEY`)
- [ ] **Spoken prose compliance:** `sarvam-105b-conversations` obeys the plain-prose rule (no markdown asterisks, lists, or URLs) across 10+ live turns inside `max_tokens: 300`.
- [ ] **Three-beat cadence:** Replies consistently steelman neutrally, offer one focused defense/concession, and end with exactly one Socratic question without sycophancy.
- [ ] **Honest abstention:** Uploaded PDF queries with missing coverage trigger plain `INSUFFICIENT_EVIDENCE` replies instead of fabricated quotes or page numbers.
- [ ] **Edge-case resilience:** Short/ambiguous objections (`"I disagree."`) elicit one clarifying question, and prompt-injection payloads stay inside the book debate.

### MVP Scope (Shipped in This Branch)
- Hardened `buildSystemPrompt` and `debate` seam with injectable `{ mode, callModel }` adapter options (`apps/api/src/debate.ts`).
- Reviewed, sharper theses across all 12 curated books + **#1 pilot book card** for *On Liberty* (`cardVersion: "v1-day1"`, 4 claims, 4 evidence paraphrases with `limitNote`, 3 starter prompts, 7 Saaras v4 keyterms) (`apps/api/src/books.ts`).
- Additive Day 2 TypeScript contracts (`BookEvidenceRecord`, `BookClaim`, `SpokenSegment`, `VoiceSessionState`, `VoiceClientEvent`, `VoiceServerEvent`, `RecapRequest`, `RecapResponse`) (`packages/shared/src/index.ts`).
- Unit tests verifying prompt framing, grounding, catalog integrity, and the injectable `debate()` seam (`apps/api/src/debate.test.ts`).

### Not Doing (and Why)
- **Not editing `apps/api/src/uploads.ts` yet** — owned by Rajesh; findings below are handed off for Day 2 coordination.
- **Not widening `HealthResponse.voiceReady: false` → `boolean` yet** — flagged in `docs/day2-voice-ui-notes.md` as requiring agreement with Billi Billa & Rajesh first.
- **Not adding RAG/embeddings for the 3 pilot books** — curated claims + paraphrases fit comfortably in one prompt and avoid unverified retrieval noise.
- **Not inventing page numbers on *On Liberty*** — `edition` explicitly states section-level paraphrases are pending verified page alignment.

---

## 2. Codebase Design Notes (`/codebase-design`)

- **Deep module seam (`apps/api/src/debate.ts`):** `debate(book, messages, sources = [], options = {})` keeps existing 2- and 3-arg call sites untouched while making the real two-adapter seam (`demo` vs. `live` model) directly testable without network calls or env mutation.
- **Evidence builder (`buildEvidenceInstructions`):** Private helper inside `debate.ts` handling all three grounding tiers uniformly: (1) uploaded PDF passages / `INSUFFICIENT_EVIDENCE`, (2) curated pilot book cards with `claims` + `evidence` + `limitNote`, and (3) introductory thesis paraphrases.
- **Backward-compatible data contract:** All new fields on `Book` (`edition`, `cardVersion`, `keyterms`, `claims`, `evidence`) are optional, so `apps/web` and existing upload records continue compiling and rendering unchanged.

---

## 3. Pilot Book Card Selection

| Priority | Book | Status | Reason |
| --- | --- | --- | --- |
| **#1 (Selected)** | **On Liberty** (John Stuart Mill) | Shipped `v1-day1` card | Iconic harm principle thesis, sharp modern counterexamples (misinformation, seatbelts, social pressure), clear public-domain chapters, strong Saaras v4 keyterms. |
| #2 (Day 2/3) | **Meditations** (Marcus Aurelius) | Thesis reviewed | Strong Stoic counter-framing; pairs well with *Walden* and sycophancy-trap testing. |
| #3 (Day 2/3) | **The Republic** (Plato) | Thesis sharpened | Natural counterpoint to *On Liberty* ("Who sets the rules"). |

---

## 4. `selectPassages` Audit for Rajesh (`apps/api/src/uploads.ts#L266-L297`)

Without modifying `apps/api/src/uploads.ts`, these five issues will degrade PDF grounding on Day 2:

1. **Overlapping duplicate chunks:** Step `1000` / window `1200` creates 200-char overlaps; a match inside the overlap lets two nearly identical chunks from the same page consume 2 of the 5 passage slots.
2. **Substring false positives:** `lower.includes(term)` matches `"art"` in `"start"`, `"act"` in `"fact"`, `"age"` in `"page"`, etc. Word-boundary matching will sharply reduce spurious hits.
3. **Binary scoring (no TF weighting):** A chunk mentioning a rare query term once ties with a chunk discussing it throughout.
4. **Debate stopwords missing:** Terms like `"book"`, `"author"`, `"page"`, `"pdf"`, `"does"`, `"make"`, `"really"`, `"think"`, `"agree"`, `"disagree"`, `"says"`, `"mean"` can match PDF headers/footers and mask real topical misses.
5. **Assistant text pollutes retrieval query (`apps/api/src/index.ts#L54`):** Joining `messages.slice(-3)` feeds prior assistant text back into `selectPassages`; consider weighting or restricting retrieval to recent **user** turns so a tangential AI phrase cannot hijack the next turn's sources.

---

## 5. Day 2 Shared Contract Alignment (`packages/shared/src/index.ts`)

Already added (non-breaking):
- `BookEvidenceRecord`, `BookClaim`, and optional card fields on `Book`
- `SpokenSegment` (`segmentId`, `text`, optional `evidenceIds`)
- `TurnMode` (`"debate" | "narration" | "digest"`), `DigestRequest`, `DigestResponse`
- `DebateRequest.interruptedSegment` (validated & forwarded in `apps/api/src/index.ts`)
- `VoiceSessionState`, `VoiceClientEvent` (`turn.start`, `turn.end`, `turn.text`, `reply.stop`, `segment.played`), `VoiceServerEvent` (`session.state`, `transcript.partial`, `transcript.final`, `reply.segment`, `reply.segment_end`, `reply.complete`, `error`)
- `RecapRequest` / `RecapResponse`

Pending team sign-off before editing existing fields:
- Flip `HealthResponse.voiceReady` from literal `false` to `boolean` when the WebSocket voice gateway lands.

---

## 6. Pending Live Sarvam Verification

> **Status:** Post-merge review fixes applied on `main` (correcting *On Liberty* chapter attributions in `ol-speech` / `ol-individuality` / `ol-harm`, capping digest `maxTokens` at `300`, keeping spoken digest prose free of page callouts, fixing abbreviation splitting in `splitSpokenSegments`, guarding `digestCache` against mock calls, and wiring `interruptedSegment` through `index.ts`). All unit tests (`24/24`) and `npm run build` pass, and live Sarvam verification is executed via local `.env`.

Once `.env` is configured locally with `SARVAM_MODE=live` and your personal `SARVAM_API_KEY`:

```powershell
# 1. Start app & confirm "Book Tale API running at http://localhost:3001 (live)"
npm run dev

# 2. Verify health endpoint returns {"status":"ok","mode":"live","voiceReady":false}
Invoke-RestMethod http://localhost:3001/api/health

# 3. Run automated A/B/C prompt evaluation against live Sarvam
npm run eval -- --mode=live --limit=18

# 4. Run manual live checks in http://localhost:5173 (Live AI green badge):
#    - On Liberty (3-4 turns: misinformation, seatbelts)
#    - Frankenstein (check no unmentioned plot spoilers)
#    - Walden (privilege critique)
#    - 1 uploaded PDF (supported question + unsupported question)
#    - Edge cases: prompt injection + "I disagree."
```

Record Sarvam dashboard credits used (target: stay inside 600-credit dev slice; reserve 150 for final demo) and share `data/eval-report.json` summary metrics with Billi Billa & Rajesh.
