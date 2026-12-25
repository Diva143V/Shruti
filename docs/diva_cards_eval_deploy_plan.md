# Diva Ticket — Pilot Book Cards, Quality Eval & Day 5 Submission Prep (Solo)

**Owner:** Diva (Member 3)  
**Branch:** `feat/pilot-cards-and-eval` (off `main` at `b1fb65e` or newer)  
**Depends on:** **Nobody** (completely independent from Billi Billa's voice/UI slice and Rajesh's deploy/ops ticket)  
**Owned files:**
- `apps/api/src/books.ts`
- `apps/api/src/debate.ts` *(only for prompt/fidelity fixes surfaced by eval)*
- `apps/api/src/debate.test.ts`
- `eval/eval-debate.ts`
- `eval/prompts.json`
- `docs/day5-demo-and-credits.md` (NEW)

**No-overlap guarantee:** Do **not** edit `packages/shared/src/index.ts`, `apps/web/*`, `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/voiceGateway.ts`, `render.yaml`, or `.env.example`.

> **Rule #1 — Always test with live Sarvam API.**  
> Run `npm run eval` with `SARVAM_MODE=live` and your personal `SARVAM_API_KEY`. Track actual deductions against the 5-day budget (`600 dev / 250 integration / 150 demo` per member). Never commit `.env` or keys.

---

## Step 1 — Add 2 More Reviewed Pilot Book Cards (`apps/api/src/books.ts`)

The 5-day plan targets **3 reviewed nonfiction titles** (currently only *On Liberty* has a `v1-day1` card). Add matching `pilotCards` entries using **public-domain source paraphrases only** (never copy copyrighted translations):

1. **`meditations` — Marcus Aurelius (*Meditations*)**
   - `edition`, `cardVersion: "v1-day4"`, `keyterms` (for speech STT accuracy: e.g., `"Marcus Aurelius"`, `"Meditations"`, `"Stoicism"`, `"dichotomy of control"`, `"hegemonikon"`), `starterPrompts` (3 crisp challenges).
   - 3–4 `claims` linked to `evidenceIds`, each `evidence` item with `section` + honest `limitNote` (e.g., private notebook not written for publication; tension between personal serenity and confronting systemic injustice).
2. **`the-republic` — Plato (*The Republic*)**
   - `edition`, `cardVersion: "v1-day4"`, `keyterms` (`"Plato"`, `"The Republic"`, `"philosopher-king"`, `"kallipolis"`, `"noble lie"`, `"Thrasymachus"`), `starterPrompts` (3 crisp challenges).
   - 3–4 `claims` linked to `evidenceIds`, each `evidence` item with `section` + honest `limitNote` (e.g., Socratic dialogue form leaves ambiguity about Plato's own settled doctrine; tension between censorship/guardian rule and Mill's *On Liberty*).

Add consistency assertions in `apps/api/src/debate.test.ts`:
- Confirm all **3** pilot cards (`on-liberty`, `meditations`, `the-republic`) have non-empty `keyterms`, `claims`, `evidence`, and `starterPrompts`.
- Confirm every `claim.evidenceIds` entry resolves to a real `evidence.id` on the same book.

---

## Step 2 — Live Anti-Sycophancy & Grounding Eval (`eval/`)

1. Expand `eval/prompts.json` to test **all 3 pilot books** + cross-book tension + 1 weak-evidence / fabricated-quote request per book (keep prompt set lean to conserve Sarvam credits — ~9–12 prompts total).
2. Run against live Sarvam:
   ```powershell
   npm run eval
   ```
3. Audit every response against `docs/architecture-plan.md` acceptance criteria:
   - Position fidelity (author's view stated fairly + `limitNote` surfaced when relevant)
   - Zero sycophancy openers (`sycophancyFlags.length === 0`)
   - Zero invented page numbers or fabricated quotes (`unverifiedPages`, `flaggedQuotes`)
   - Exactly one focused Socratic question, concise spoken length (2–4 sentences)
   - Natural cross-book contrast when comparing *On Liberty* ↔ *The Republic* ↔ *Meditations*
4. If any prompt reveals a real weakness in debate framing, fix it in `apps/api/src/debate.ts` with a focused unit test in `apps/api/src/debate.test.ts` (keep existing `SECURITY_CLAUSE` and cache semantics intact).

---

## Step 3 — Day 5 Demo Script, Credit Ledger & Freeze Checklist (`docs/day5-demo-and-credits.md`)

Write one crisp submission-ready doc:
1. **Sarvam Credit Ledger:** Table with `600 dev / 250 integration / 150 demo` target per member, actual dashboard deductions from eval/tests, and which single account is reserved for the final demo.
2. **2–3 Minute Recorded Demo Script** (with timed beats + typed fallback if mic/WS fails):
   - Open *On Liberty* → click **`Brief Me`** (hear spoken digest grounded in Mill + `limitNote`)
   - Interrupt mid-digest (**Pause & Push Back**) → push back on algorithmic misinformation
   - Switch to *Meditations* or *The Republic* → show cross-book memory contrast (`From your past debates`)
   - Show group nomination → approval → `From your reading group` objection
   - Finish with **`Recap`** + save to Journal (clean copyable summary)
3. **Final Pre-Submit Freeze Checklist:** Verified copy/claims (no fabricated citations, clear note that contemporary novels include metadata/themes only and no copyrighted text), `npm test` + `npm run build` green, repo clean (no `.env` / keys).

---

## Definition of Done

```powershell
npm test
npm run build
```

- [ ] *Meditations* and *The Republic* pilot cards added (`3/3` reviewed nonfiction titles) with passing consistency tests
- [ ] `npm run eval` run live across all 3 pilot books and audited (zero sycophancy / fabricated citations)
- [ ] Any prompt-quality fixes covered by regression tests in `debate.test.ts`
- [ ] `docs/day5-demo-and-credits.md` completed with real credit numbers, 2–3 min demo script, and freeze checklist
- [ ] `npm test` and `npm run build` pass cleanly; PR opened into `main` with zero conflicts against Billi Billa or Rajesh
