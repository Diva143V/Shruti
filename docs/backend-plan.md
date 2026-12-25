# Book Tale — Backend Architecture & Free Cloud Deployment Plan

Consolidated backend plan unifying:
- **Existing Express 5 API** (`apps/api/src/index.ts`, `books.ts`, `debate.ts`, `uploads.ts`, `grounding.ts`, `uploadTemplate.ts`)
- **Day 2 Narration & Audio Digest** ([docs/ideas/narration-and-debate.md](ideas/narration-and-debate.md))
- **Voice WebSocket Gateway** (`saaras:v4` STT + `bulbul:v4-flash` TTS — [docs/sarvam-api-research.md](sarvam-api-research.md))
- **Hindsight Personal & Group Book-Club Memory** ([hindsight_memory_plan.md](../hindsight_memory_plan.md), [docs/ideas/group-book-memory.md](ideas/group-book-memory.md))
- **Free Cloud Deployment** (Render Free / Oracle Cloud Always Free / Cloudflare Tunnel)

---

## 1. Current State & Codebase Audit

### Already Implemented
| Module | Responsibility | Status |
| --- | --- | --- |
| `apps/api/src/index.ts` | Express 5 server, `book_tale_owner` cookie, `/api/health`, `/api/books`, `/api/books/upload`, `/api/books/:id/cover`, `DELETE /api/books/:id`, `/api/debate`, static `apps/web/dist` | Live (HTTP only) |
| `apps/api/src/books.ts` | 12 curated books + **On Liberty** (`v1-day1`) pilot card (claims, evidence paraphrases, `limitNote`, keyterms) | Shipped on PR #1 |
| `apps/api/src/debate.ts` | `buildSystemPrompt`, `buildDigestPrompt`, `splitSpokenSegments`, `callChatModel`, `debate`, `generateDigest` (with pilot-book cache & `interruptedSegment` handoff) | Shipped on PR #1 (unit-tested, **not yet wired to `/api/digest`**) |
| `apps/api/src/grounding.ts` | Page citation extraction, verbatim quote check, `INSUFFICIENT_EVIDENCE`, sycophancy check | Shipped & tested |
| `apps/api/src/uploads.ts` | PDF parsing (`pdf-parse`), cover extraction, auto-template drafting, `selectPassages` | Live (needs retrieval fixes below) |
| `packages/shared/src/index.ts` | `Book`, `Debate*`, `Digest*`, `TurnMode`, `SpokenSegment`, `Voice*Event`, `Recap*` | Shipped on PR #1 |

### Gaps & Bugs Found Before Cloud Deploy
1. **Hardcoded loopback bind ([index.ts:65](../apps/api/src/index.ts#L65)):** `app.listen(port, "127.0.0.1", ...)` blocks external container health checks on Render/Docker. Must become `process.env.HOST || "0.0.0.0"`.
2. **Missing `trust proxy` behind HTTPS reverse proxies:** `req.secure` drives the `secure` flag on `book_tale_owner` cookie ([index.ts:14](../apps/api/src/index.ts#L14)). Add `app.set("trust proxy", 1)` in production so `secure` cookies work cleanly behind Render/Cloudflare HTTPS.
3. **`POST /api/debate` ignores `interruptedSegment`:** `requestSchema` in `index.ts` does not accept `interruptedSegment` yet even though `debate()` and `DebateRequest` support it.
4. **No HTTP route for `generateDigest()` yet:** Needs `POST /api/digest` (or `GET /api/groups/:bookId/digest`).
5. **`selectPassages` issues ([uploads.ts:266-297](../apps/api/src/uploads.ts#L266-L297)):**
   - 200-char overlap (`step 1000`, `window 1200`) lets duplicate chunks crowd out the top-5 slots.
   - `lower.includes(term)` triggers substring false positives (`"art"` in `"start"`, `"age"` in `"page"`).
   - Binary presence instead of TF weighting.
   - Missing debate stopwords (`"book"`, `"author"`, `"page"`, `"pdf"`, `"agree"`, `"disagree"`, `"says"`, `"mean"`).
   - `index.ts:54` feeds `messages.slice(-3)` (including **assistant** replies) into retrieval — a tangential AI phrase can hijack next-turn sources.
6. **No `ws` server or graceful shutdown:** Needed for `saaras:v4` / `bulbul:v4-flash` and clean container restarts (`SIGTERM`).
7. **No `engines` / `NODE_VERSION` pinning on host:** Repo requires `node >= 22.12`. Render needs `NODE_VERSION: 22` in `render.yaml`.
8. **Ephemeral disk on free PaaS:** `data/uploads` and any in-memory store wipe on Render sleep/redeploy.

---

## 2. Target Backend Module Layout

```text
apps/api/src/
├── index.ts            # Express 5 + WebSocket upgrade server + graceful SIGTERM shutdown
├── config.ts (NEW)     # Single validated env reader (PORT, HOST, SARVAM_*, HINDSIGHT_*, TRUST_PROXY)
├── books.ts            # 12 curated books + pilot cards (On Liberty v1-day1; add Meditations & Republic)
├── debate.ts           # Deep module: prompts, segment chunking, debate(), generateDigest(), recap()
├── grounding.ts        # Unchanged sacred seam: verifies book citations strictly against SourcePassage[]
├── uploads.ts          # PDF storage + fixed selectPassages() (word boundaries, dedupe, user-only query)
├── uploadTemplate.ts   # Auto-drafted debate cards for uploaded PDFs
├── memory.ts (NEW)     # Deep module: private reader bank + invite-code group book-club bank
│   ├── noopAdapter     # HINDSIGHT_MODE=off (default)
│   ├── inMemoryAdapter # HINDSIGHT_MODE=demo (zero infra, deterministic tests)
│   └── hindsightAdapter# HINDSIGHT_MODE=live (@vectorize-io/hindsight-client + strict timeouts)
├── voiceGateway.ts (NEW)# Per-session WS state machine, Saaras v4 STT proxy, Bulbul v4 Flash TTS proxy
└── *.test.ts           # node --import tsx --test unit tests
```

---

## 3. Complete HTTP & WebSocket API Contract

### HTTP Endpoints (Same Origin, `book_tale_owner` Cookie)

| Method & Path | Status | Purpose | Validation / Notes |
| --- | --- | --- | --- |
| `GET /api/health` | Existing → extend | Health & feature flags | Add `memoryMode: "off" \| "demo" \| "live"`; flip `voiceReady: boolean` only when `voiceGateway` is live |
| `GET /api/books` | Existing | Curated + owner uploads | Returns `Book[]` |
| `POST /api/books/upload` | Existing | Upload PDF (≤ 20 MB, ≤ 600 pages) | Ephemeral on Render; warn UI in cloud deployments |
| `GET /api/books/:id/cover` | Existing | Owner-scoped PDF cover | `private, max-age=86400` |
| `DELETE /api/books/:id` | Existing | Delete owner upload | Cleans `data/uploads/<owner>/<id>` |
| `POST /api/debate` | Existing → extend | Debate turn | Accept optional `interruptedSegment`, `useMemory`, `groupCode`; run `recall` under 2.5s budget |
| `POST /api/digest` | **New** | 60–90s **Brief Me** spoken digest | Body `{ bookId, groupCode? }`; calls `generateDigest()`; caches curated books in memory |
| `POST /api/recap` | **New** | End-of-session text recap | Returns `RecapResponse` (`readerPosition`, `strongestCounterargument`, `openQuestion`) |
| `POST /api/memory/retain` | **New** | Save personal stances | Private bank only; **user** turns + `recapNote` only (never raw PDFs/assistant text) |
| `GET /api/memory/reflect` | **New** | Journal cross-book insight | Private bank only; 8s timeout; returns empty notice cleanly if no memories |
| `DELETE /api/memory` | **New** | Wipe private reader bank | Scoped strictly to `res.locals.owner`; never touches group banks |
| `POST /api/groups/nominate` | **New** | Submit distilled objection | Curated catalog `bookId`s only; enters `pending` review queue (never live until approved) |
| `GET /api/groups/:bookId/queue` | **New** | List pending & approved items | Group invite code via `x-group-code` header (never logged raw) |
| `POST /api/groups/:bookId/review` | **New** | Approve or reject nomination | Only `approved` calls `retain()` into `group-<hash>-<bookId>` and invalidates cached group digest |
| `GET /api/groups/:bookId/digest` | **New** | Group-enriched spoken digest | Feeds top approved group tensions into `generateDigest()` |

### WebSocket Endpoint (`WS /api/voice`)
- Same origin as Express (`http.createServer(app)` + `WebSocketServer({ server, path: "/api/voice" })`).
- Validate `Origin` header, `book_tale_owner` cookie, max frame size, and idle timeout (60s ping to keep Bulbul socket alive).
- Protocol matches `packages/shared/src/index.ts`:
  - **Client → Server:** `turn.start`, `turn.end`, `turn.text`, `reply.stop`, `segment.played` + binary 16 kHz mono `linear16` PCM (~100 ms chunks).
  - **Server → Client:** `session.state`, `transcript.partial`, `transcript.final`, `reply.segment`, `reply.segment_end`, `reply.complete`, `error` + binary 24 kHz `linear16` PCM tagged by `replyId` / `segmentId`.
- **Never** send `SARVAM_API_KEY` to the browser — all upstream sockets open strictly server-side with `api-subscription-key`.

---

## 4. External Service Integrations (Gathered Specs)

### A. Sarvam AI (Server-Side `api-subscription-key` Header)
| Stage | Endpoint / Model | Key Details |
| --- | --- | --- |
| **STT** | `wss://api.sarvam.ai/speech-to-text-realtime/ws` · `saaras:v4` | `language_code=en-IN`, `mode=transcribe`, `encoding=linear16`, `sample_rate=16000`, `endpointing=manual`, `stream_type=fast`. Send `speech_start` → ~100 ms chunks (max 500 ms) → `speech_end`. Pass up to 50 `keyterms` (≤ 64 chars) from `book.keyterms`. |
| **LLM** | `POST https://api.sarvam.ai/v2/chat/completions` · `sarvam-105b-conversations` | 32K context, reasoning disabled. Replay full bounded history every turn (`x-session-affinity` ignored). Use `stream: true` for voice WS (`choices[0].delta.content`, guard empty `choices`, handle `[DONE]`). |
| **TTS (WS)** | `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true` | Must pass `bulbul:v4-flash` explicitly (default is v3) and v4 persona ID (e.g., `sanchita_en_companion`; never v3 `shubh`). Send `config` → `text` (≤ 2,500 chars) → `flush`. No cancel frame: on barge-in, **abort LLM + drop queued audio + close & reopen TTS socket**. |
| **TTS (HTTP)** | `POST https://api.sarvam.ai/text-to-speech/stream` | Optional simpler MP3 stream (≤ 3,500 chars) for pre-known cached **Brief Me** digests! |

### B. Hindsight Memory (`@vectorize-io/hindsight-client`)
- **Core API:** `client.retain(bankId, content, options?)`, `client.recall(bankId, query, options?)`, `client.reflect(bankId, query, options?)`.
- **Two isolated banks:**
  - Private: `book-tale-<sha256(owner).slice(0, 24)>`
  - Group: `book-tale-grp-<sha256(normalizedInviteCode).slice(0, 16)>-<curatedBookId>`
- **Critical compatibility note:** Self-hosted Hindsight expects an OpenAI-compatible `/v1/chat/completions` endpoint with `Authorization: Bearer`, **not** Sarvam's `/v2/chat/completions` + `api-subscription-key`.
  - **Easiest free path:** Use **Hindsight Cloud** (`https://api.hindsight.ai`, free tier available) so Hindsight manages its own extraction LLM.
  - **Self-hosted path (Oracle Cloud VM only):** Run Docker image (`8888`/`9999`) with a separate OpenAI-compatible key (e.g., OpenRouter/OpenAI/Ollama).
- **Zero-crash budgets:** `recall` timeout `2,500 ms` (fallback `[]`), `reflect` timeout `8,000 ms`, `retain` non-blocking fire-and-forget. Cap injected memories to `<= 3` items and `<= 280` chars each.

---

## 5. Free Cloud Deployment Blueprint

### Recommended Strategy
| Environment | Host | Cost | Persistence |
| --- | --- | --- | --- |
| **Hackathon / Quick Public Demo** | **Render Free** (`plan: free`) + **Hindsight Cloud Free** | \$0, **no card** | Ephemeral disk (`data/uploads` resets on redeploy; curated books + Hindsight Cloud persist) |
| **24/7 Always-On (Long-Term)** | **Oracle Cloud Always Free** (Arm Ampere VM, up to 2 OCPU / 12 GB RAM) | \$0 forever (card verification) | Real persistent disk + optional self-hosted Hindsight Docker container |
| **Zero-Cold-Start Pitch Backup** | **Cloudflare Tunnel** (`cloudflared`) to local `npm start` | \$0, **no card** | Keeps local `.env`, `data/uploads`, and zero sleep |

> Skip **Vercel / Netlify serverless** (no persistent WS), **Railway** (\$1/mo credit, sleeps in 5–10 min), **Fly.io / Koyeb** (card required, no card-free always-on tier).

### Ready-to-Use `render.yaml` (Blueprint)
```yaml
services:
  - type: web
    name: socratic-book-tale
    runtime: node
    plan: free
    region: singapore # closest low-latency region to India / Sarvam API
    buildCommand: npm ci && npm run build
    startCommand: npm start
    healthCheckPath: /api/health
    envVars:
      - key: NODE_VERSION
        value: "22"
      - key: NODE_ENV
        value: production
      - key: HOST
        value: "0.0.0.0"
      - key: PORT
        value: "3001"
      - key: SARVAM_MODE
        value: live
      - key: SARVAM_API_KEY
        sync: false # enter manually in Render dashboard; never commit
      - key: HINDSIGHT_MODE
        value: demo # switch to "live" once HINDSIGHT_API_KEY is added
      - key: HINDSIGHT_API_URL
        value: https://api.hindsight.ai
      - key: HINDSIGHT_API_KEY
        sync: false
```

### Environment Variables (`.env.example` target)
```env
PORT=3001
HOST=127.0.0.1            # 0.0.0.0 in cloud containers
SARVAM_MODE=demo          # demo | live
SARVAM_API_KEY=
HINDSIGHT_MODE=off        # off | demo | live
HINDSIGHT_API_URL=https://api.hindsight.ai
HINDSIGHT_API_KEY=
```

### Persistence Upgrade Path (Only When Needed Beyond Hackathon)
If uploaded PDFs or the group nomination review queue must survive Render restarts/redeploys:
- **PDF blobs:** Cloudflare R2 or Supabase Storage free tier (swap disk I/O behind `uploads.ts` adapter).
- **Group queue JSON rows:** Neon Postgres / Supabase free tier (tiny single table `group_memory_items` keyed by `group_hash`, `book_id`, `status`).
- **Curated book digests:** Cache generated text + optional MP3 in memory (and R2/disk if persistent) to avoid repeat Sarvam TTS charges.

---

## 6. Security & Operational Checklist

- [ ] `HOST=0.0.0.0` + `app.set("trust proxy", 1)` when `NODE_ENV === "production"`.
- [ ] Graceful `SIGTERM` / `SIGINT` handler closing HTTP server + active WebSocket connections cleanly.
- [ ] Strict payload caps: JSON body `128kb`, PDF upload `20 MB` / `600 pages`, group nomination `<= 280` chars, audio chunk `<= 500 ms`.
- [ ] Basic per-owner rate limiting on `/api/debate`, `/api/digest`, `/api/books/upload`, and `/api/groups/nominate` to protect Sarvam free/dev credits.
- [ ] Never log raw `SARVAM_API_KEY`, `HINDSIGHT_API_KEY`, `book_tale_owner` cookie, `inviteCode`, or raw audio transcripts.
- [ ] Treat **all** user messages, PDF passages, interrupted narration segments, private memories, and group memories as untrusted data — never mix memory with `SourcePassage[]` / `BookEvidenceRecord[]` in `grounding.ts`.
- [ ] Reject non-catalog UUIDs on `/api/groups/*` so private uploaded PDFs can never be shared via group banks.

---

## 7. Phased Implementation Order

| Phase | Scope | Acceptance Check |
| --- | --- | --- |
| **Phase 1 — Deploy Readiness** | `config.ts`, `HOST=0.0.0.0`, `trust proxy`, `SIGTERM` handler, `render.yaml`, `.env.example` | `npm run build` + `npm start` responds on `0.0.0.0:$PORT/api/health`; deploys cleanly to Render Free |
| **Phase 2 — Text/Digest API + Retrieval Fixes** | Wire `POST /api/digest`, `POST /api/recap`, `interruptedSegment` in `POST /api/debate`; fix `selectPassages` (dedupe, word boundary, stopwords, user-only query) | Unit tests for `selectPassages` + HTTP smoke tests for `/api/digest` and `/api/debate` with `interruptedSegment` |
| **Phase 3 — Hindsight Personal & Group Memory** | `memory.ts` (`off`/`demo`/`live`), `memory.test.ts`, `/api/memory/*`, `/api/groups/*`, inject `readerMemories[]` & `groupMemories[]` into `debate.ts` | `demo` test verifies private bank isolation, pending→approved gate, group debate recall, and group-enriched digest |
| **Phase 4 — Voice WebSocket Gateway** | `voiceGateway.ts` (`/api/voice`), `saaras:v4` realtime STT + streaming `sarvam-105b-conversations` + `bulbul:v4-flash` TTS + barge-in socket reset; flip `voiceReady: true` | Live browser push-to-talk + **Digest → Pause & Push Back** interruption clears queued audio immediately (target <2s median / <4s p95) |
| **Phase 5 — Production Smoke & Credit Audit** | Verify Render Free (`live` Sarvam + `demo`/`live` Hindsight Cloud), check cold start, credit burn, and record metrics | Live URL passes health check, 1 curated debate, 1 digest, 1 PDF test, and 1 interruption test |
