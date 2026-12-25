# Narration + Socratic Debate: Active Reading Companion

## Problem Statement
How might we help active readers and students listen to key book or PDF ideas, immediately challenge what they just heard aloud, and retain what matters—in one tight, voice-first loop built on Book Tale's existing Sarvam stack?

## Recommended Direction
Unify **narration** and **debate** around a single interaction loop: **Digest → Listen → Pause & Push Back**.

Instead of building a separate audiobook player alongside a separate chatbot, both modes share the same `bulbul:v4-flash` streaming pipeline, `SpokenSegment` contract, and `reply.stop` barge-in state machine already defined in [packages/shared/src/index.ts](../../packages/shared/src/index.ts) and [day2-voice-ui-notes.md](../day2-voice-ui-notes.md). When a reader starts a book or uploaded PDF, they can play a **60–90 second narrated digest** (or section narration) that ends with one provocative question. Pressing push-to-talk (or `Space`) mid-narration stops audio immediately, captures the exact interrupted `SpokenSegment` as grounding context, and flips seamlessly into a Socratic debate turn via `sarvam-105b-conversations`.

This keeps hackathon scope ruthlessly small while creating a genuinely differentiated experience: passive listening becomes active critical thinking in one press.

## Direction Stress-Test

| Direction | User Value | Feasibility | Differentiation |
| --- | --- | --- | --- |
| **Chosen: Interruptible Digest + Narration → Debate** | High — solves passive retention for students/readers | High — reuses `SpokenSegment`, `reply.stop`, `sources`, and `bulbul:v4-flash` | High — seamless barge-in from narration into grounded debate |
| Standalone Audiobook Player + Chatbot | Medium — two disconnected flows | Medium — extra playback/seek UI state | Low — feels like two bolted-on apps |
| Full Multi-Voice Studio + Cross-Book Arena + Languages | High eventually, risky now | Low for hackathon — multiplies TTS cost & QA surface | High, but high chance of half-finished demo |

## Key Assumptions to Validate
- [ ] **Credit budget:** Pre-generating or caching a 60–90 second `bulbul:v4-flash` digest per pilot book fits comfortably inside the team's Sarvam dev credit slice (test exact credit burn on *On Liberty* first).
- [ ] **Interrupted context quality:** Passing the last played/interrupted `SpokenSegment` (`segmentId` + text + `evidenceIds`/PDF page) as grounding context makes the first debate turn feel immediate and coherent.
- [ ] **Latency target:** Pressing push-to-talk during narration drops queued TTS audio instantaneously on the client and returns the first spoken debate segment within ~2s median / ~4s p95.
- [ ] **Spoken prose formatting:** Digest scripts and debate replies written without markdown, lists, or raw URLs sound natural and crisp in `bulbul:v4-flash`.

## MVP Scope (In — Hackathon Pace)
1. **Short Narrated Digest ("Brief Me"):** 60–90 second plain-prose audio briefing for *On Liberty* (pilot card) and uploaded PDFs (from sampled/selected pages), ending with one open Socratic question.
2. **Interruptible Narration ("Pause & Push Back"):** Reuse the existing `ready → listening → finalizing → responding → ready` state machine so interrupting narration cleanly stops audio and passes the active segment into `POST /api/debate` / WebSocket debate.
3. **Shared Voice Contracts:** Extend `packages/shared/src/index.ts` with additive narration mode / active-segment context fields only after agreeing with Billi Billa & Rajesh.
4. **Session Notes:** Save the combined digest takeaway + debate transcript into the existing local Journal ([journal.ts](../../apps/web/src/journal.ts)).

## Not Doing (and Why)
- **Full audiobook scrubbing / chapter library / background media controls** — High UI complexity, distracts from the core active-reading loop.
- **Multi-voice "Author vs. Critic" theatrical narration** — Doubles TTS cost and complicates speaker transitions before one voice works reliably.
- **Cross-book "Author vs. Author" arena** — Fun V2 idea using existing `connections`, but dilutes single-book grounding proof during the demo.
- **Hindi / code-switched narration & debate** — Defer until English (`en-IN`) narration + barge-in latency and pronunciation are verified end-to-end.
- **Live word-by-word PDF karaoke highlighting** — Keep PDF evidence citations at the page/segment level first; defer exact span highlighting until Rajesh stabilizes `selectPassages`.

## Open Questions
1. Should narrated digests for the 3 pilot books be **cached server-side** (saving TTS credits and eliminating latency) while uploaded PDF digests are generated on demand?
2. Do we want distinct `bulbul:v4-flash` persona/pace settings for **narrator** vs. **debate partner**, or keep one calm consistent voice for V1?
3. When a user pauses narration without speaking, should the UI offer a one-tap **"Challenge this point"** prompt chip alongside push-to-talk?
