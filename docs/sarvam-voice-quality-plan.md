# Sarvam Bulbul Voice Quality Plan

## Goal Description

Identify every factor in Shruti's codebase causing Sarvam Bulbul TTS to sound less genuine/natural than Sarvam's own website demo, and define a minimal, verifiable plan to match Sarvam's clean studio quality across **Voice Preview**, **Read & Narrate**, **Story mode**, and **Live Voice Debate**.

## Root-Cause Audit (What's Affecting the Voice Right Now)

| # | Impact | Issue | Where in code |
| --- | --- | --- | --- |
| 1 | **High** | **Per-book DSP overrides distort voices.** Curated book profiles shift `pitch` (`-0.14` to `+0.05`, e.g., Dracula `-0.14`, Frankenstein `-0.09`, God of the Woods `-0.08`), `pace` (`0.86`–`1.07`), `loudness`, and `temperature` (`0.5`–`0.8`). Sarvam's website plays baseline **`pitch: 0.0, pace: 1.0, loudness: 1.0, temperature: 0.6`**, and Sarvam's docs advise picking a fitting persona rather than shifting pitch/pace. | [`bookAudioProfiles.ts`](../apps/api/src/bookAudioProfiles.ts#L45-L260), [`soundPrefs.ts`](../apps/web/src/audio/soundPrefs.ts#L87-L111) |
| 2 | **High** | **One WebSocket opened & closed per sentence (choppy prosody).** `synthesizeSegment` opens a fresh `wss://api.sarvam.ai/text-to-speech/ws`, sends a single sentence + immediate `flush`, then closes it. Every sentence is synthesized with zero cross-sentence breathing/intonation context, unlike Sarvam's website which renders the passage continuously. | [`voiceGateway.ts`](../apps/api/src/voiceGateway.ts#L536-L670), [`voiceGateway.ts`](../apps/api/src/voiceGateway.ts#L960-L1035) |
| 3 | **High** | **Low-rate MP3 (`22050` Hz) + missing `enable_preprocessing: true`.** REST `/api/voice/preview` and `/api/voice/speak` hardcode `output_audio_codec: "mp3", speech_sample_rate: 22050`. **None** of the 4 Sarvam TTS call sites pass `enable_preprocessing: true` (so numbers, dates, abbreviations, and mixed-script text aren't normalized before synthesis). | [`app.ts`](../apps/api/src/app.ts#L422-L433), [`app.ts`](../apps/api/src/app.ts#L555-L569), [`voiceGateway.ts`](../apps/api/src/voiceGateway.ts#L311-L322), [`voiceGateway.ts`](../apps/api/src/voiceGateway.ts#L589-L600) |
| 4 | **Medium–High** | **Raw PCM WebSocket playback hazards.** WebSocket `synthesizeSegment` skips `stripWavHeaderIfPresent` (only `synthesizeV4ProRest` calls it), `enqueuePcm24k` drops odd trailing bytes with `Math.floor(byteLength / 2)` (risking sample misalignment/clicks if a frame splits mid-sample), and uses only a `20 ms` jitter buffer (`ctx.currentTime + 0.02`), causing micro-pops on network jitter. | [`voiceGateway.ts`](../apps/api/src/voiceGateway.ts#L634-L639), [`voice.ts`](../apps/web/src/voice.ts#L95-L137) |
| 5 | **Medium** | **Background ambience & SFX are ON by default.** `ambienceEnabled: true` (`0.18`) and `sfxEnabled: true` (`0.32`) play rain/wind/hearth/library loops behind narration, making the voice feel veiled/colored compared to Sarvam's dry studio preview. | [`soundPrefs.ts`](../apps/web/src/audio/soundPrefs.ts#L17-L22) |
| 6 | **Medium** | **Over-eager emotion tagging on `bulbul:v4-pro`.** `applyProEmotionTags` prepends `<whisper>` to *every* sentence when `mood === "suspense"` and `<happy>` to *every* sentence for `warm`/`lively`, making Pro sound theatrical instead of natural. | [`emotionTags.ts`](../apps/api/src/emotionTags.ts#L8-L32) |
| 7 | **Diagnostic** | **Silent browser-voice fallback in Story mode.** If `speakMessage` fails (key/mode/400/422), `BookReader.tsx` falls back to OS `speechSynthesis` (only showing a notice banner), which sounds robotic. | [`BookReader.tsx`](../apps/web/src/components/BookReader.tsx#L853-L863) |

> **Note:** Our WebSocket config already uses **`language_code`** (the current official Sarvam parameter name), NOT the older `target_language_code`.

## Key Decisions for Review

- **Baseline "True to Sarvam" defaults vs. book mood:** Phase 1 resets book signature defaults to **`pitch: 0.0, pace: 1.0, loudness: 1.0, temperature: 0.6`** (keeping each book's curated persona speaker ID) and defaults `ambienceEnabled` to `false` (users can still turn ambience or Fine-tune sliders back on manually).
- **Audio fidelity vs. bandwidth:** Switching REST `/api/voice/preview` and `/api/voice/speak` from `mp3` @ `22050` Hz to **`wav` @ `24000` Hz** (cleanest audio, ~2–4× larger downloads) or **`mp3` @ `24000` Hz** (smaller downloads, good fidelity). Verify Sarvam's exact accepted sample rate for `mp3` vs `wav` in live testing.

## Proposed Changes

### Phase 1 — Quick, High-Impact Quality Wins (Zero Architecture Risk)

#### `apps/web/src/audio/soundPrefs.ts`
- In `buildBookSignatureVoice(...)`, keep the book's curated `speaker` / `regionalSpeakers` / `proSpeaker`, and **default `pitch: 0.0`, `pace: 1.0`, `loudness: 1.0`, `temperature: 0.6`** so voices play at Sarvam's natural studio baseline without DSP pitch-shift artifacts.
- Set `DEFAULT_SOUND_PREFS.ambienceEnabled = false` (SFX toggle stays configurable in Sound Mixer).

#### `apps/api/src/app.ts`
- On **both** `POST /api/voice/preview` and `POST /api/voice/speak`:
  - Add `enable_preprocessing: true` to the Sarvam request body.
  - Upgrade `speech_sample_rate` from `22050` → `24000` (with codec choice `wav` vs `mp3` confirmed before implementation).
  - Include `enable_preprocessing` / codec / sample rate in cache keys so stale `22050` Hz MP3 entries aren't returned.

#### `apps/api/src/voiceGateway.ts`
- Add `enable_preprocessing: true` to **both** `synthesizeV4ProRest` and the WebSocket `config.data` payload.
- Run `stripWavHeaderIfPresent` on WebSocket `audio` chunks too (defensive parity with `synthesizeV4ProRest`).

#### `apps/api/src/emotionTags.ts`
- Remove blanket mood-to-tag forcing (`if (mood === "suspense") return "<whisper>..."` and `if (mood === "warm" || mood === "lively") return "<happy>..."`).
- Only keep explicit user-authored tags or rare literal cues (`whispered`, `sighed`, `laughed`) so `bulbul:v4-pro` stays natural across long paragraphs.

### Phase 2 — Smooth Live Streaming (No Gaps, Clicks, or Choppy Sentences)

#### `apps/web/src/voice.ts`
Fix PCM playback stability in `enqueuePcm24k`:
1. **Carry over odd bytes:** Maintain a `pendingByte: Uint8Array | null` buffer across incoming WebSocket binary chunks so a 16-bit PCM sample split across two frames is never dropped or misaligned.
2. **Jitter lead-in:** Increase the initial schedule buffer from `0.02s` → `0.10s` (`Math.max(ctx.currentTime + 0.1, nextPlayTime)`) when starting a new reply / recovering from underrun so chunks stitch seamlessly with zero micro-gaps.
3. **Avoid forced browser resampling glitches:** Create `playCtx = new AudioContext()` at native hardware rate (let Web Audio's resampler handle the `24000` Hz `AudioBuffer`).

#### `apps/api/src/voiceGateway.ts`
- **Reuse one Bulbul WebSocket per reply** instead of opening/closing a brand-new TLS WebSocket for every single sentence:
  - Open the upstream Bulbul socket once when a reply starts, send `config` once (`enable_preprocessing: true`, `min_buffer_size: 50`, `output_audio_codec: "linear16"`, `speech_sample_rate: 24000`), push each sentence as `{ type: "text", data: { text } }`, and send a single `{ type: "flush" }` once the LLM finishes (or flush per paragraph if latency needs a nudge).
  - Keep `reply.stop` barge-in intact by aborting and closing the single socket on interruption.

### Phase 3 — A/B Diagnostic Verification (Live Against Sarvam Website)

Run a small local compare script (outside the repo) with `.env`'s `SARVAM_API_KEY` to generate side-by-side clips for the exact same sentence + speaker:
1. **Current Shruti settings** (`mp3` `22050` Hz, `enable_preprocessing: false`, book `pitch: -0.09`, `pace: 0.90`)
2. **Website-baseline settings** (`wav` `24000` Hz, `enable_preprocessing: true`, `pitch: 0.0`, `pace: 1.0`, `loudness: 1.0`, `temperature: 0.6`)

## Open Questions

1. **Codec preference for `/api/voice/preview` and `/api/voice/speak`:** Prefer **lossless `wav` @ `24000` Hz** (cleanest audio, larger downloads) or **`mp3` @ `24000` Hz** (smaller downloads, good fidelity)?
2. **Ambience default:** Should `ambienceEnabled` default to **`false`** (studio-clean voice matching Sarvam's website) or stay **`true`** (atmospheric book feel)?
3. **Confirm exact affected view:** Did you hear the quality gap in **Story mode**, **Read & Narrate**, **Preview voice**, or **Live Voice Debate**? (Also note whether a "using browser narration instead" banner appeared in Story mode.)

## Verification Plan

### Automated Tests
```sh
npm test
npm run build
```
Update/add unit tests covering:
- `bookAudioProfiles.test.ts`: `applyProEmotionTags` no longer forces `<whisper>` / `<happy>` from `mood` alone; book profiles remain valid.
- `voiceGateway.test.ts`: single upstream WS reuse per reply, `enable_preprocessing: true` sent in config, WAV header stripped on WS audio chunks.
- `voice.ts` PCM helper test: odd-byte frame split produces identical intact `Int16` samples without shift/clicks.

### Manual Verification
1. Open **Library → On Liberty**, expand **Voice settings**, and compare **Preview voice** (exact same speaker + sentence) directly against Sarvam's website playground.
2. Check browser DevTools **Network** tab on `/api/voice/preview` and `/api/voice/speak` to verify `200 OK` (not falling back to browser TTS) and `24000` Hz audio.
3. Run one **Live Voice Debate** turn and verify smooth, gap-free, click-free streaming across multiple sentences with natural intonation.
