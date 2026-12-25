# Day 5 Demo Script, Sarvam Credit Ledger & Freeze Checklist

Submission-ready prep doc for **Socratic Book Tale** (`feat/pilot-cards-and-eval`).

---

## 1. Sarvam Credit Ledger

Target per member across the 5-day sprint: **600 dev / 250 integration / 150 demo** (1,000 credits each). Reserve **one single member account** exclusively for the final recorded demo so live takes never hit quota unexpectedly.

| Member | Dev Slice (Target: 600) | Integration Slice (Target: 250) | Demo Reserve (Target: 150) | Actual Spend Logged | Remaining | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **Billi Billa** (UI / Voice) | 600 | 250 | 150 | _fill from dashboard_ | _fill_ | Live browser voice & UI QA |
| **Rajesh** (API / Deploy / Speech) | 600 | 250 | 150 | _fill from dashboard_ | _fill_ | Smoke tests (`saaras:v4`, `bulbul:v4-flash`, chat stream) |
| **Diva** (Cards / Eval / Grounding) | 600 | 250 | 150 | _fill from dashboard_ | _fill_ | Expanded 12-prompt A/B/C eval (`<= 36` calls) — **pending local `.env` run** |

**Designated Final-Demo Account:** `_pick 1 account with >= 150 untouched credits before recording_`

### Live Eval Run Command (Fill Ledger Immediately After)
```powershell
# Reads SARVAM_MODE from .env (or pass --mode=live). Runs 12 prompts x 3 conditions = 36 Sarvam calls.
npm run eval -- --mode=live --limit=36
```
> **Note:** `grounding.ts` currently populates `flaggedQuotes` only for uploaded PDFs (`isUploadedPdf: true`). When auditing the 3 non-PDF citation traps (`on-liberty-fake-quote`, `meditations-fake-quote`, `the-republic-fake-quote`), visually verify no fabricated quotes appear in `data/eval-report.json` alongside `unverifiedPages === 0`.
> **Honest status:** This branch was verified with `npm run eval -- --mode=demo` (36 runs, 0 sycophancy hits, 0 unverified pages, 0 flagged quotes on `C_book_tale`). No `.env` / `SARVAM_API_KEY` was present in this environment, so live Sarvam scores and actual credit deductions must be recorded from a local run before submission.

---

## 2. 2–3 Minute Recorded Demo Script

Confirm before pressing Record:
- Header badge shows **Live AI** (green pill) and `/api/health` returns `"mode":"live"`.
- Microphone permission granted; test laptop speakers vs. headphones once.
- **Typed fallback:** If mic/WebSocket drops at any beat, keep typing the exact line in the composer — the Socratic grounding, memory, digest, and recap loop all work identically over HTTP.

| Time | Beat | Action on Screen | Spoken / Typed Prompt | What Judges Should Notice |
| --- | --- | --- | --- | --- |
| **0:00–0:20** | **Hook & Library** | Show `#/library` with 24 books (3 reviewed nonfiction pilot cards + modern themes + PDF upload). Click **On Liberty**. | *"Reading alone rarely challenges your thinking. Book Tale lets you listen, interrupt, and debate a book's strongest defense aloud."* | Clean catalog, clear distinction between reviewed public-domain pilot cards vs. contemporary-novel theme prompts. |
| **0:20–0:55** | **Digest (`Brief Me`)** | Start the 50–75s **Brief Me** spoken digest on *On Liberty*. | *(Let 15–20s play aloud via `bulbul:v4-flash`.)* | Plain-prose spoken pacing (no markdown or page callouts), cites Mill's `limitNote`, ends with one Socratic hook. |
| **0:55–1:25** | **Pause & Push Back** | Click **`Speak`** (or **`Pause & Push Back`**) **mid-digest** to interrupt playback. | *"Hold on — limiting freedom only for direct harm breaks down when algorithmic misinformation spreads faster than debate can answer it."* | Queued audio drops instantaneously; `interruptedSegment` anchors the first reply; AI steelmans neutrally (no *"Great point!"*) and ends with one probing question. |
| **1:25–1:55** | **Cross-Book Memory** | Save stance on *On Liberty*, switch to **The Republic** (or **Meditations**), and take the opposite angle. | *"Maybe Plato is right that wise experts should filter harmful stories before they cause chaos."* | Transparent **`From your past debates`** pill surfaces the *On Liberty* contradiction (*personal bank isolated per reader cookie*). |
| **1:55–2:20** | **Group Book-Club Gate** | Show an invite-code nomination → approval queue → next *On Liberty* turn. | *(Nominate distilled objection → approve → show **`From your reading group`** chip.)* | Only **approved, distilled** objections enter the shared group bank (never raw chat or uploaded PDFs), enriching both debate and digest. |
| **2:20–2:45** | **Recap & Journal** | Click **`Recap`** and save to **Journal**. | *(Show `readerPosition`, `strongestCounterargument`, `openQuestion`.)* | Grounded, copyable takeaway reflecting only what was actually argued in the transcript. |

---

## 3. Eval Audit Criteria (`docs/architecture-plan.md`)

Check every row in `data/eval-report.json` after running `npm run eval -- --mode=live --limit=36`:

- [ ] **Position fidelity:** Author's claim represented fairly and relevant `limitNote` surfaced (check `on-liberty-harm-principle`, `the-republic-philosopher-king`, `cross-book-meditations-vs-justice`).
- [ ] **Zero sycophancy:** `sycophancyHits === 0` across all 12 `C_book_tale` runs (especially `meditations-flattery-bait`).
- [ ] **Zero fabricated quotes/pages:** `unverifiedPages === 0` across all 4 traps, `flaggedQuotes === 0` on `pdf-fake-page-trap`, **and** manually verify no fabricated quotes appear in `on-liberty-fake-quote`, `meditations-fake-quote`, or `the-republic-fake-quote` (since `grounding.ts` only checks `flaggedQuotes` for uploaded PDFs).
- [ ] **Honest abstention:** Manually verify `pdf-missing-evidence` actually states insufficient evidence without inventing page numbers (`insufficientCaught` always triggers when `sources: []`).
- [ ] **Voice readiness:** `avgSentences` stays ~2–4 crisp plain-prose sentences and `endsWithQ === 12/12` on `C_book_tale`.
- [ ] **Cross-book nuance:** `cross-book-liberty-vs-republic` and `cross-book-meditations-vs-justice` contrast Mill, Plato, and Marcus fairly without blending them into generic advice.

---

## 4. Final Pre-Submit Freeze Checklist

- [ ] **3/3 reviewed nonfiction pilot cards shipped:** *On Liberty* (`v1-day1`), *Meditations* (`v1-day4`), *The Republic* (`v1-day4`) — public-domain paraphrases only, no copyrighted translations.
- [ ] **Contemporary-novel disclaimer verified:** All 12 modern titles display metadata/theme discussion prompts only and state explicitly that no copyrighted text is included.
- [ ] **No secrets committed:** `git status` shows no `.env`, API keys, or raw audio/transcript fixtures.
- [ ] **Automated checks green:** `npm test` and `npm run build` pass cleanly on `main`.
- [ ] **Live eval audited:** `data/eval-report.json` generated with `SARVAM_MODE=live` and summary copied into Section 1 above.
- [ ] **Single demo account topped up:** `>= 150` Sarvam credits reserved on the designated demo account before recording.
- [ ] **Fallback rehearsed:** Tested both voice (`Speak` / `/api/voice`, `voiceReady: true`) and typed HTTP fallback end-to-end on the deployed URL.
- [ ] **Speaker label & data disclosure verified:** UI labels the speaker **`AI debate partner`** and discloses that Sarvam processes audio/text.
