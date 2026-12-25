# Day 1 Sarvam Speech & API Findings (Rajesh → Billi Billa & Diva)

Verified live against the personal Sarvam account on **2026-12-25** using `SARVAM_MODE=live` on branch `feat/day1-sarvam-speech-checks` (branched from `origin/main` commit `6fff66d`). Zero credentials or raw audio files are committed.

> **Runtime note:** Node.js `v25.8.2` (undici `7.24.4`) supports custom `api-subscription-key` headers directly in built-in `globalThis.WebSocket`, so all Day 1 smoke-test scripts run with zero extra npm dependencies.

---

## 1. Live API Baseline & Validation Audit

Started `apps/api/src/index.ts` in live mode and confirmed startup log:
`Book Tale API running at http://localhost:3001 (live)` with empty `stderr`.

| Check | Result | Notes |
| --- | --- | --- |
| `GET /api/health` | `200 OK` | `{"status":"ok","mode":"live","voiceReady":false}` |
| `GET /` (built `apps/web/dist`) | `200 OK` | Serves SPA root cleanly |
| `POST /api/debate` (*On Liberty*, live) | `200 OK` | **808 ms** wall time, `mode: "live"`, 3 crisp sentences, 1 Socratic question, `sycophancyFlags: []`, `status: "no_source_pdf"` |
| `POST /api/debate` malformed `{}` | `400` | Rejected cleanly by Zod validation |
| `POST /api/debate` unknown `bookId` | `404` | Clean JSON error |
| `POST /api/books/upload` fake PDF | `422` | Rejected by PDF header check |
| `POST /api/books/upload` blank PDF | `422` | Rejected by readable-text minimum |
| `POST /api/books/upload` 21 MB file | `400` | Rejected by Multer 20 MB limit |
| `POST /api/debate` client abort (100 ms) | Clean | Client received `AbortError`; server logged zero errors and `/api/health` remained `ok` |

### Code Change Shipped (`apps/api/src/index.ts`)
- Added a client-disconnect `AbortController` / `res.on("close")` guard on `POST /api/debate` so Express never calls `res.json()` or `res.status(502)` after a client clicks **Stop** mid-reply.
- **Day 2 handoff for Diva (`apps/api/src/debate.ts`):** `callChatModel()` currently uses only `AbortSignal.timeout(...)`. Adding an optional `signal?: AbortSignal` parameter on `callChatModel()` and `debate()` will allow client disconnects and WebSocket `reply.stop` events to immediately cancel upstream Sarvam HTTP requests and save credits.

---

## 2. Bulbul v4 Flash Streaming TTS (`apps/api/scripts/smoke-bulbul.ts`)

- **Endpoint:** `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true`
- **Auth:** `api-subscription-key` header (server-side only)
- **Config sent:** `language_code: "en-IN"`, `speaker: "sanchita_en_companion"`, `output_audio_codec: "linear16"`, `speech_sample_rate: 24000`
  - Confirmed `language_code` (without `target_language_code`) is accepted cleanly.

| Check | Open (ms) | TTFA / TTFB (ms) | Total (ms) | Chunks | Bytes | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| WS full synthesis (2 sentences, 12.12 s audio) | 248 | **428** | 1,482 | 9 | 581,760 | `sawFinal: true` (`event_type === "final"`) |
| WS barge-in close (1st chunk abort) | — | 422 | — | 1 | 20,160 | Closed cleanly on first chunk |
| WS recovery on fresh socket (1 sentence) | — | **384** | 939 | — | 231,360 | `sawFinal: true`, clean recovery |
| HTTP `POST /text-to-speech/stream` (`mp3`) | — | **374** | 755 | — | 45,975 | `200`, `audio/mpeg` |

**Observed audio frame shape** (`data.audio` redacted):
```json
{
  "type": "audio",
  "data": {
    "request_id": "20261225_c6b05f87-8b29-4d72-a4bf-25b93863e23c",
    "content_type": "audio/pcm",
    "audio": "<base64 len=26880>"
  }
}
```
Completion frame matched `type === "event"` and `data.event_type === "final"`.

---

## 3. Saaras v4 Realtime STT (`apps/api/scripts/smoke-saaras.ts`)

- **Endpoint:** `wss://api.sarvam.ai/speech-to-text-realtime/ws`
- **Query params verified:** `model=saaras:v4`, `language_code=en-IN`, `mode=transcribe`, `encoding=linear16`, `sample_rate=16000`, `endpointing=manual`, `stream_type=fast`, `keyterms=["John Stuart Mill","On Liberty","Frankenstein"]`
- **Audio input:** Bulbul v4 Flash `24 kHz` `linear16` mono PCM downsampled to `16 kHz` (12.0 s, streamed in 100 ms / 3,200-byte binary frames between `speech_start` and `speech_end`).

| Metric | Value |
| --- | --- |
| Socket open | **243 ms** |
| `session.begin` received | 309 ms (echoes resolved config + `keyterms`) |
| `transcript.partial` count | **28** |
| `transcript.final` count | **1** |
| **`speech_end → transcript.final`** | **531 ms** |
| Transcript accuracy (round-trip) | **100% verbatim match** (final corrected partial `"John Stewart Mill"` → `"John Stuart Mill"` and `"on Liberty"` → `"On Liberty"`) |

**Observed event shapes:**
```json
{
  "event": "session.begin",
  "request_id": "...",
  "config": {
    "model": "saaras:v4",
    "language_code": "en-IN",
    "encoding": "linear16",
    "sample_rate": 16000,
    "stream_type": "fast",
    "mode": "transcribe",
    "keyterms": ["John Stuart Mill", "On Liberty", "Frankenstein"],
    "turn_detection": "manual"
  }
}
```
```json
{
  "event": "transcript.partial",
  "utterance_idx": 0,
  "text": "John Stewart Mill argues",
  "speech_start_s": 0,
  "speech_end_s": 1.9
}
```

---

## 4. Sarvam 105B Conversations SSE Streaming (`apps/api/scripts/smoke-chat-stream.ts`)

- **Endpoint:** `POST https://api.sarvam.ai/v2/chat/completions` (`model: "sarvam-105b-conversations"`, `stream: true`, `stream_options: { include_usage: true }`, `max_tokens: 150`)
- **Status:** `200`, `text/event-stream; charset=utf-8`
- **TTFT:** **491 ms** · **Total:** **660 ms**
- **Stream behavior:** `32` chunks, `1` chunk with empty `choices` (final usage chunk — guard confirmed necessary), `sawDone: true`
- **First chunk keys:** `["id", "choices", "created", "model", "object"]`
- **Usage reported:** `prompt_tokens: 59`, `completion_tokens: 50`, `total_tokens: 109`, `reasoning_tokens: 0`

---

## 5. End-to-End Voice Latency Budget (Measured Building Blocks)

| Stage | Measured Latency |
| --- | --- |
| Saaras v4 `speech_end → transcript.final` | 531 ms |
| Sarvam 105B SSE TTFT | 491 ms |
| Bulbul v4 Flash WS TTFA (warm/fresh socket) | 384–428 ms |
| **Estimated combined release → first audio chunk** | **~1.41–1.45 s** |

Comfortably under the architecture plan's **< 2.0 s median** design target (before browser AudioWorklet buffering and sentence-boundary waiting).

---

## 6. Sarvam Dashboard Credit Usage (To Fill From Dashboard)

| Test | Approximate Usage | Dashboard Credits Used |
| --- | --- | --- |
| Live `POST /api/debate` (2 calls, 1 aborted) | ~300 max output tokens/call | _check Sarvam dashboard_ |
| Sarvam 105B SSE smoke test | 109 total tokens | _check Sarvam dashboard_ |
| Bulbul v4 Flash WS + barge-in + HTTP stream | ~12.1 s + ~4.8 s + short sentence | _check Sarvam dashboard_ |
| Saaras v4 realtime WS smoke test | 12.0 s audio | _check Sarvam dashboard_ |
| **Dev allocation remaining (target: 600 dev / 250 integration / 150 demo)** | — | _record before Day 2_ |

---

## 7. Day 2 WebSocket Gateway Readiness & Team Alignment

### Shared Contracts Already Landed on `main` (`packages/shared/src/index.ts`)
- `VoiceSessionState` (`ready`, `listening`, `finalizing`, `responding`, `error`)
- `VoiceClientEvent` (`turn.start`, `turn.end`, `turn.text`, `reply.stop`, `segment.played`)
- `VoiceServerEvent` (`session.state`, `transcript.partial`, `transcript.final`, `reply.segment`, `reply.segment_end`, `reply.complete`, `error`)
- `SpokenSegment`, `DigestRequest`, `DigestResponse`, `RecapRequest`, `RecapResponse`

### Pending Coordination Before Day 2 Implementation
1. **Flip `HealthResponse.voiceReady` (`false` → `boolean`):** Requires sign-off with Billi Billa & Diva when the WebSocket gateway route goes live.
2. **`turnId` / `replyId` / `segmentId` enforcement:** Gateway will drop any stale Saaras/LLM/Bulbul frames whose `replyId` does not match the active reply, close the Bulbul socket immediately on `reply.stop`, and keep a fresh socket ready for the next turn (validated in Section 2).
3. **Optional `AbortSignal` on `debate.ts`:** Agree with Diva to pass an optional `signal?: AbortSignal` through `debate()` → `callChatModel()` so cancelled turns abort upstream Sarvam calls immediately.
4. **`selectPassages` audit (`apps/api/src/uploads.ts`):** Acknowledged Diva's 5 findings from [day1-debate-grounding-notes.md](day1-debate-grounding-notes.md) (200-char overlap dupes, substring false positives, binary TF scoring, missing debate stopwords, and restricting retrieval query in `index.ts` to recent **user** turns). Scheduled for Day 2 alongside the WebSocket gateway.

---

## 8. Re-Running Day 1 Smoke Tests

```powershell
# Bulbul v4 Flash WS + barge-in + HTTP /stream compare (writes data/smoke/bulbul-24k.pcm)
npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-bulbul.ts --http-compare

# Saaras v4 realtime WS (reuses data/smoke/bulbul-24k.pcm or accepts --input <file>)
npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-saaras.ts

# Sarvam 105B SSE streaming
npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-chat-stream.ts
```
