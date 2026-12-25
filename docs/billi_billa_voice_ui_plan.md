# Billi Billa Ticket — End-to-End Voice + Phase 2/3 UI (Solo Vertical Slice)

**Owner:** Billi Billa (Member 1)  
**Branch:** `feat/voice-and-ui-e2e` (off `main` at `b1fb65e` or newer)  
**Depends on:** **Nobody** (fully self-contained — owns the entire voice + shared contract + UI slice so nothing pairs across teammates)  
**Owned files:**
- `packages/shared/src/index.ts` (`HealthResponse.voiceReady: boolean`, `GroupMemoryItem.processing?`)
- `apps/api/src/voiceGateway.ts` (NEW) + `apps/api/src/voiceGateway.test.ts` (NEW)
- `apps/api/src/index.ts`, `apps/api/src/app.ts` (`voiceReady` flag + `/api/voice` WS upgrade)
- `apps/api/package.json` (`ws`, `@types/ws`), `package.json` (`test` script)
- `apps/web/src/components/Debate.tsx`, `apps/web/src/components/Journal.tsx`, `apps/web/src/api.ts`, `apps/web/src/voice.ts` (NEW), `apps/web/public/audio/pcm-processor.js` (NEW), `apps/web/src/style.css`

**No-overlap guarantee:** Does **not** touch `books.ts`, `debate.ts`, `debate.test.ts`, `eval/*`, `render.yaml`, or `.env.example`.

> **Rule #1 — Always test with live Sarvam API.**  
> Reuse the verified provider shapes in `docs/day1-sarvam-speech-findings.md`. Run with `SARVAM_MODE=live` and `HINDSIGHT_MODE=demo`. Never commit `.env`, paste keys, or log raw audio/cookies/invite codes/transcripts.

---

## Step 1 — Shared Contract Updates (`packages/shared/src/index.ts`)

1. Widen `HealthResponse.voiceReady` from literal `false` to `boolean`.
2. Add optional `processing?: "pending" | "failed" | "blocked"` to `GroupMemoryItem` (matches `memoryWorkflow.ts` `queue()`).

---

## Step 2 — Phase 2/3 UI Hookup (`apps/web`)

1. **`Debate.tsx`:**
   - **`Brief Me` (`POST /api/digest`):** Pass `{ bookId, groupCode? }` (`book.source === "sample"` only for `groupCode`). Render `script` and keep `segments[]` for voice playback.
   - **`Recap` (`POST /api/recap`):** Enable once conversation has ≥1 user turn (alternating roles). Display `{ readerPosition, strongestCounterargument, openQuestion }` in recap modal with copy button.
   - **Memory badges & group code:** Compact invite-code input (`min 4` chars, saved in `localStorage`, never in URL) + `Use memory` toggle (`useMemory` on `POST /api/debate`). Render `recalledMemories[]` (`From your past debates`) and `groupMemories[]` (`From your reading group`) separately from PDF citations.
   - **Save with `Idempotency-Key`:** Send `Idempotency-Key: <journalEntry.id>` to `POST /api/memory/retain`; handle `202 { accepted: true, saved: false, queued: true }` honestly (`"Saved to Journal · syncing memory"`).
   - **`Share with group`:** Curated books only (`POST /api/groups/nominate`); enforce `distilledArgument <= 280` and `counterQuestion <= 200` chars client-side.
2. **`Journal.tsx`:**
   - **`Synthesize insights` (`GET /api/memory/reflect`):** Show `memoryCount` + reflection text; handle `409` (still processing) and `502` gracefully.
   - **`Clear memory` (`DELETE /api/memory`):** Confirm before deleting; handle `409`/`502` without wiping local Journal entries.
   - **Group review queue (`GET /api/groups/:bookId/queue`, `POST /api/groups/:bookId/review`):** Send `X-Group-Code` header. Approval returns **`202` with `status: "pending"`** — show `Pending`/`Failed`/`Blocked` states and poll queue briefly (max ~10 s / 5 polls) until `approved`.

---

## Step 3 — Voice WebSocket Gateway (`apps/api/src/voiceGateway.ts`)

1. **Setup:** Add `ws` + `@types/ws` to `@book-tale/api` for the inbound browser WS server; use Node's built-in `globalThis.WebSocket` for outbound Sarvam sockets. Attach `/api/voice` upgrade in `index.ts` and close active sessions in `SIGTERM`/`SIGINT`.
2. **Security & bounds:** Validate `Origin` (same-origin in prod; `localhost:5173`/`127.0.0.1:5173` in dev), require `book_tale_owner` cookie + valid `bookId` (never pass `groupCode` in URL query string — send inside `turn.start` / init JSON). Cap binary PCM frame ≤ `500 ms` (`16 KB` at `16 kHz` `linear16`), utterance ≤ `45 s`, idle timeout `5 min`, plus turn rate limiting.
3. **Pipeline:**
   - `demo`: deterministic `transcript.final`, `reply.segment`s, `reply.complete` (0 credits).
   - `live`:
     - **STT (`saaras:v4`):** `wss://api.sarvam.ai/speech-to-text-realtime/ws` (`en-IN`, `transcribe`, `linear16`, `16000`, `endpointing=manual`, `stream_type=fast`, `keyterms` from `book.keyterms`).
     - **LLM (`sarvam-105b-conversations` SSE):** Reuse `buildSystemPrompt`/`buildDigestPrompt` + parallel memory recall (`<= 2.5 s`) + `interruptedSegment`. Guard empty-`choices` usage chunk; flush on sentence boundaries into `SpokenSegment`s.
     - **TTS (`bulbul:v4-flash`):** `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true` (`en-IN`, `sanchita_en_companion`, `linear16`, `24000`). Forward PCM binary chunks + `reply.segment_end` + `reply.complete` (with `grounding`).
4. **Cancellation & barge-in:** Track one `activeReplyId` per session; drop stale frames whose ID doesn't match. On `reply.stop` (or new `turn.start`), abort SSE, **close active Bulbul WS immediately**, emit `reply.complete { interrupted: true }`, and open a fresh Bulbul socket for next turn. Handle blank transcripts & duplicate `turn.end`.
5. **Flip `voiceReady`:** Update `/api/health` in `app.ts` to report `voiceReady: true` when `/api/voice` is attached.
6. **Tests (`apps/api/src/voiceGateway.test.ts`, wired into `npm test`):** Bad origin, invalid `bookId`, oversized PCM frame, happy-path event sequence + grounding, `reply.stop` abort/drop-late-frames/recovery, blank transcript/duplicate `turn.end`, idle timeout.

---

## Step 4 — Browser Voice Client & Polish (`apps/web`)

1. **`apps/web/public/audio/pcm-processor.js`:** `AudioWorkletNode` downsampling mic input to **`16 kHz` mono `linear16` PCM**, sending ~100 ms (`3,200`-byte) binary frames between `turn.start` and `turn.end`.
2. **`apps/web/src/voice.ts`:** Sequential **`24 kHz` mono `linear16` PCM** playback queue keyed by `replyId`/`segmentId`. On barge-in / **Stop** / `reply.stop`, immediately stop active `AudioBufferSourceNode`s, clear queued chunks, drop mismatched `replyId` frames, and emit `segment.played` for the last heard segment.
3. **UI integration & fallback:** Gate mic button on `health.voiceReady === true` (always keep typed input usable on mic denial or WS drop). Live `aria-live="polite"` caption strip, **Digest → Pause & Push Back** attaching `interruptedSegment`, `Escape` stop shortcut, focus-visible styles, and mobile (`390×844`) + desktop (`1440×900`) check. Reuse parchment (`#f8f5ef`) / library green (`#1f4a32`) tokens.

---

## Definition of Done

```powershell
npm test
npm run build
```

- [ ] Part A HTTP UI verified live (`Brief Me`, `Recap`, `Idempotency-Key` save, badges, group nominate → approve poll, Journal reflect/clear)
- [ ] `voiceGateway.ts` + `voiceGateway.test.ts` pass and `/api/voice` logs zero PII/audio/keys
- [ ] Live browser push-to-talk, captions, playback, barge-in, and **Digest → Pause & Push Back** work (target `< 2 s` median / `< 4 s` p95)
- [ ] Typed input remains fully functional when mic/WS is unavailable
- [ ] `npm test` and `npm run build` pass cleanly; PR opened into `main`
