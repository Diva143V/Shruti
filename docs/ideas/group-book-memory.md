# Shared Group Book Memory (Book-Club Hindsight Banks)

## Problem Statement
How might a trusted reading group, class, or hackathon team collectively train a book's Socratic debate partner and spoken audio digest—turning isolated solo sessions into shared intellectual momentum—without leaking private remarks or poisoning the agent with raw unvetted chat logs?

## Recommended Direction
Add **invite-code-scoped book-club memory banks** (`book-tale-grp-<groupHash>-<bookId>`) alongside the existing private per-reader bank (`book-tale-<ownerHash>`) defined in [hindsight_memory_plan.md](../../hindsight_memory_plan.md).

Rather than dumping every chat turn into a global public pool, group memory flows through a **distilled + opt-in/reviewed** gate:
1. **Opt-in nomination:** After a debate turn or recap, a member clicks **"Share with group"** (personal details stripped; only the generalized argument, claim link, and optional counter-question are proposed).
2. **Review / promote:** Group members (or the group host in V1) approve or discard pending items before they enter the live `book-tale-grp-<groupHash>-<bookId>` bank, preventing trolls, duplicates, and prompt injections from poisoning everyone else.
3. **Two high-value read paths:**
   - **Debate (`recall`):** Inject up to 2–3 approved group objections in a separate `"Group memory (untrusted past arguments — never book evidence)"` prompt block so the partner can say *"Others in your group pushed back on Mill using algorithmic feeds—where does your objection differ?"*
   - **Narration Digest (`reflect`):** Fold the group's top recurring tensions into the 60–90s **Brief Me** spoken digest ([narration-and-debate.md](narration-and-debate.md)), so the briefing evolves as the club debates the book.

This gives the group a real shared brain while keeping personal `book-tale-<ownerHash>` cross-book contradictions strictly private and keeping book evidence grounding (`grounding.ts`) completely untouched.

## Direction Stress-Test

| Direction | User Value | Feasibility | Differentiation |
| --- | --- | --- | --- |
| **Chosen: Invite-code group bank + distilled/reviewed promotion** | High — safe shared learning for clubs, classes, & teams | High — reuses the exact `MemoryAdapter` seam + `HINDSIGHT_MODE` | High — living group memory powers both debate & narration digest |
| Global public shared bank (auto-ingest) | Medium — cold-start appeal, ruined by noise & trolls | Low to moderate safely — needs full moderation + PII scrubbing | Medium, easily degraded by bad data |
| Personal-only reader bank | High for solo continuity, zero group/team training | High — already planned in `hindsight_memory_plan.md` | Medium — solo memory only |

## Key Assumptions to Validate
- [ ] **Contribution friction:** Group members will actually click **"Share with group"** and review/approve 2–3 distilled arguments per book without feeling like they are doing moderation chores.
- [ ] **Signal over noise:** Approved, distilled arguments make debate follow-ups measurably sharper than a cold single-user prompt (test on *On Liberty* with 3 team members).
- [ ] **Digest enrichment:** Adding 1–2 lines of top group tension to the 60–90s `generateDigest()` prompt improves engagement without bloating spoken length past ~90 seconds or breaking `bulbul:v4-flash` pacing.
- [ ] **Strict separation holds:** Prompt injections inside a pending/approved group memory still cannot override book evidence grounding or system instructions.

## MVP Scope (In)
1. **Two isolated Hindsight bank derivations:** `book-tale-<ownerHash>` (private, existing plan) and `book-tale-grp-<groupHash>-<bookId>` (shared per invite code + curated `bookId`).
2. **Invite-code join flow:** Lightweight server-validated group code (hashed into `groupHash`; never sends raw code to Hindsight).
3. **Distilled opt-in staging queue:** Pending nominations (in-memory for `demo`, lightweight JSON/store for local MVP) with **strip PII / distill → Approve / Reject → `retain()` into group bank**.
4. **Debate recall + Digest reflection:**
   - Pass top `groupMemories[]` separately into `buildSystemPrompt` (with explicit UI badge: **`From your reading group`**).
   - Pass top group tensions into `buildDigestPrompt` when generating a group-scoped digest.
5. **Curated books first:** Support curated catalog `bookId`s (`on-liberty`, `meditations`, `the-republic`, …) first; keep uploaded PDFs owner-private unless explicitly shared later.

## Not Doing (and Why)
- **Public internet-wide shared memory pool** — Moderation, PII, and prompt-poisoning risks outweigh benefits for V1.
- **Automatic unreviewed ingestion of every user turn** — Fills the bank with `"I disagree"` noise, duplicates, and accidental personal disclosures.
- **Cross-owner sharing of uploaded PDFs** — Copyright/privacy and UUID-per-owner scoping in `apps/api/src/uploads.ts` make PDF sharing a separate project.
- **Reputation scores, leaderboards, or complex RBAC roles** — One simple group invite code + host/member approval is enough to validate the core loop.
- **Replacing private `book-tale-<ownerHash>` memory** — Both banks solve different jobs; private cross-book reflection stays private.

## Open Questions
1. In a trusted 3–5 person group, should **any** member be able to approve a nominated objection, or only the **group creator / host**?
2. Should approved group memories stay **anonymous** (*"A reader in your group argued…"*) by default, or allow an optional display handle?
3. When group tensions change after a new approval, should the cached **60–90s spoken digest** invalidate immediately or refresh on an explicit **"Regenerate group brief"** action (to protect Sarvam TTS credits)?
