# Day 1 Execution Plan — Rajesh (Speech & API Backend)

**Role:** Member 2 — Express API, Voice Transport, Saaras v4 (STT), Bulbul v4 Flash (TTS) & Cancellation  
**Owned files:** `apps/api/` (`src/index.ts`, `src/uploads.ts`, plus Day 1 standalone Sarvam smoke-test scripts if added under a clean folder)  
**Repo:** https://github.com/chvnagarjunababu14-boop/Socratic-BookTale  
**Day 1 Goal:** Activate live Sarvam API first, verify live website requests through `apps/api`, independently smoke-test **Saaras v4** realtime STT and **Bulbul v4 Flash** streaming TTS against your live Sarvam account, record actual latency/errors/credit deductions, and finalize the Day 2 WebSocket gateway plan.

> **Rule #1 — Always test with live Sarvam API.**  
> Do **not** run backend or website checks in `demo` mode. Every time you test the website today, confirm `Book Tale API running at http://localhost:3001 (live)`, `/api/health` returns `"mode":"live"`, and the UI header badge says **Live AI**. Never commit `.env` or expose `SARVAM_API_KEY` to the browser.

---

## Step 1 (DO THIS FIRST): Set Up Repo & Enable Live Sarvam API

1. **Pull the latest `main` branch and install dependencies** (Node.js 22.12+ required):
   ```sh
   git clone https://github.com/chvnagarjunababu14-boop/Socratic-BookTale.git
   cd Socratic-BookTale
   npm ci
   ```
   *(If you already cloned the repo, run `git checkout main && git pull origin main && npm ci`.)*

2. **Create your local `.env` file at the repository root** (copy `.env.example`):
   ```powershell
   # PowerShell
   Copy-Item .env.example .env
   ```
   ```sh
   # macOS / Linux / Git Bash
   cp .env.example .env
   ```

3. **Edit `.env` to activate live Sarvam mode** using **your own** Sarvam API key:
   ```env
   SARVAM_MODE=live
   SARVAM_API_KEY=your_personal_sarvam_api_key_here
   PORT=3001
   ```
   - Confirm `.env` is ignored via `git status` — never commit or push `.env`.
   - Always keep `SARVAM_API_KEY` strictly server-side using the `api-subscription-key` header.

4. **Start the website and API together:**
   ```sh
   npm run dev
   ```
   *(Or after building: `npm run build && npm start`.)*

5. **Confirm live Sarvam mode BEFORE anything else:**
   - API console must print:
     `Book Tale API running at http://localhost:3001 (live)`
   - Check `/api/health`:
     ```powershell
     Invoke-RestMethod http://localhost:3001/api/health
     ```
     Must return `status: ok`, `mode: live`, `voiceReady: false`.
   - Open `http://localhost:5173` and verify the top-right pill reads **Live AI**.
   - Send one live test turn in the website (e.g., *On Liberty* → click a starter prompt) and confirm a real `sarvam-105b-conversations` reply comes back.
   - Restart the API whenever `.env` changes.

6. **Create your Day 1 feature branch:**
   ```sh
   git checkout -b feat/day1-sarvam-speech-checks
   ```

---

## Step 2: Audit Existing API & Verify Live Behavior

Before testing speech endpoints, verify the current backend behaves cleanly under live Sarvam mode:

1. **Test live `POST /api/debate` directly and note latency:**
   ```powershell
   $body = @{
     bookId = "on-liberty"
     messages = @(
       @{ role = "user"; content = "Is limiting freedom only to prevent harm realistic in modern cities?" }
     )
   } | ConvertTo-Json -Depth 4
   Measure-Command {
     $res = Invoke-RestMethod http://localhost:3001/api/debate -Method Post -ContentType "application/json" -Body $body
     Write-Output ($res | ConvertTo-Json -Depth 5)
   }
   ```
   - Verify `mode` is `"live"`, reply is 2–4 sentences, and ends with one Socratic question.
   - Note the end-to-end wall time (ms) in your Day 1 log.

2. **Check error handling & validation:**
   - Confirm malformed body `{}` returns `400`.
   - Confirm unknown `bookId` returns `404`.
   - Confirm PDF upload validation rejects fake PDFs (`422`), blank PDFs (`422`), and >20 MB files (`400`).
   - *(Optional)* Review `apps/api/src/index.ts` and ensure aborting a request from the browser doesn't cause unhandled rejections or log credentials.

3. **Run the live website flow yourself:**
   - Open `http://localhost:5173`, confirm **Live AI** badge, upload a small text PDF, send a debate turn with retrieved passages, and click **Stop** mid-reply to see how the backend behaves when the client aborts.

---

## Step 3: Independently Smoke-Test Saaras v4 (STT) & Bulbul v4 Flash (TTS)

Follow the exact contracts documented in `docs/sarvam-api-research.md`:

### A. Saaras v4 Realtime Speech-to-Text
- **Endpoint:** `wss://api.sarvam.ai/speech-to-text-realtime/ws`
- **Auth:** `api-subscription-key: <SARVAM_API_KEY>` header (server-side only!)
- **Query params to verify:**
  - `model=saaras:v4`
  - `language_code=en-IN`
  - `mode=transcribe`
  - `encoding=linear16`
  - `sample_rate=16000`
  - `endpointing=manual`
  - `stream_type=fast`
- **Checks to execute:**
  1. Open a short Node.js WebSocket connection using a short (2–4 s) 16 kHz mono `linear16` PCM sample (100 ms chunks).
  2. Send `{"event":"speech_start"}` → stream audio chunks → send `{"event":"speech_end"}` (or `{"event":"flush"}`).
  3. Confirm you receive `transcript.partial` events and one `transcript.final` event.
  4. Test passing a couple of book `keyterms` (e.g., `["John Stuart Mill", "Frankenstein"]`) and verify format is accepted.
  5. Record: connection status, auth success, event JSON shapes, and `speech_end → transcript.final` latency (ms).

### B. Bulbul v4 Flash Streaming Text-to-Speech
- **Endpoint:** `wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true`
- **Auth:** `api-subscription-key: <SARVAM_API_KEY>` header (server-side only!)
- **Important:** Do **not** omit `model` (defaults to `bulbul:v3`) and do **not** use the v3 short name `shubh`. Start with `sanchita_en_companion` (per `docs/sarvam-api-research.md`).
- **Checks to execute:**
  1. Send the initial `config` message (`data.language_code: "en-IN"`, `data.speaker: "sanchita_en_companion"`, `output_audio_codec` / `speech_sample_rate` = `24000` `linear16`).
  2. Send 1–2 short sentences via `text` messages (`data.text`), then `flush`.
  3. Decode `data.audio` chunks, verify non-empty audio bytes, and confirm you receive the `event` message with `data.event_type === "final"`.
  4. Test closing the socket mid-synthesis (simulating user barge-in/interruption) and opening a fresh socket for the next sentence.
  5. *(Optional sanity compare)* Try `POST https://api.sarvam.ai/text-to-speech/stream` on one short sentence to verify HTTP fallback behavior.
  6. Record: accepted codec/sample rate, persona sound quality, time to first audio chunk (ms), and exact JSON frame shapes.

*(Keep any scratch audio files out of git — do not commit `.wav`/`.pcm`/`.mp3` test outputs or `.env`.)*

---

## Step 4: Document Findings & Prep Day 2 WebSocket Contract

1. **Draft the Day 2 gateway checklist** (coordinate with Billi Billa & Diva before modifying `packages/shared/src/index.ts`):
   - Confirm exact browser ↔ gateway JSON events from `docs/architecture-plan.md`:
     - Client → Server: `turn.start`, `turn.end`, `turn.text`, `reply.stop`, `segment.played`
     - Server → Client: partial/final transcript, reply segments, segment boundaries, status updates, error events
   - Confirm `turnId` / `replyId` tagging plan so cancelled audio never replays.
   - Confirm whether `sarvam-105b-conversations` streaming (`stream: true`) works cleanly with your account (note SSE `choices[0].delta.content` and `[DONE]`).

2. **Check Sarvam dashboard credit deductions:**
   - Record credits used today for: (a) live website text turns, (b) Saaras v4 test, (c) Bulbul v4 Flash test.
   - Compare against your 600-credit dev allocation (reserve 250 for integration/rehearsal + 150 for final demo).

3. **Run build verification & test live website:**
   ```sh
   npm run build
   npm start
   ```
   Verify `http://localhost:3001` loads with **Live AI** and handles a real debate turn cleanly.

4. **Commit & push your branch:**
   ```sh
   git status
   git add -A
   git commit -m "Verify live Sarvam STT, TTS, and chat API contracts"
   git push -u origin feat/day1-sarvam-speech-checks
   ```
   *(Double-check `.env` and any audio test files are NOT staged!)*

---

## Day 1 Definition of Done

- [ ] `.env` configured locally with `SARVAM_MODE=live` and personal `SARVAM_API_KEY` (not committed)
- [ ] Confirmed **Live AI** badge and live `POST /api/debate` responses with timing recorded
- [ ] Saaras v4 realtime WebSocket smoke-tested (partials + final transcript + exact event shapes logged)
- [ ] Bulbul v4 Flash WebSocket smoke-tested (`config` → `text` → `flush` → audio chunks + `final` completion event logged)
- [ ] Rate limits / credit usage checked on Sarvam dashboard
- [ ] `npm run build` passes cleanly
- [ ] Findings shared with Billi Billa & Diva to kick off Day 2 WebSocket gateway + browser mic integration
