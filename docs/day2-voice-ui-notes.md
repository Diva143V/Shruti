# Day 2 Voice UI Mounting Notes (Billi Billa → Rajesh & Diva)

Handoff notes from Billi Billa's Day 1 pass mapping where Day 2 push-to-talk (`saaras:v4` realtime STT + `bulbul:v4-flash` streaming TTS) attaches inside `apps/web/src/components/Debate.tsx`, aligned to `docs/architecture-plan.md`.

## 1. Per-Session UI State Machine

Keep the voice state orthogonal to `messages` so typed debate continues working identically when `voiceReady === false` or when audio/WS fails:

```
ready → listening → finalizing → responding → ready
          │             │            │
          └── cancel ───┴─ reply.stop / barge-in ─► ready
```

| State | Composer / Voice UI | Thread / Status UI |
| --- | --- | --- |
| `ready` | Push-to-talk button idle (`Hold to speak`); text composer enabled | Normal thread scroll |
| `listening` | Push-to-talk active (warm pulsing ring, `Release to send`) | Live partial caption strip renders `transcript.partial` |
| `finalizing` | Mic disabled briefly (`Finalizing…`) | Show final transcript before sending turn |
| `responding` | **Stop** button active (also interrupts playback on click or new press) | Assistant text streams; audio queue plays chunks tagged with `replyId` |
| `error` | Clear inline error banner (reuse `.error-banner.composer-error`); keep text draft intact | Fall back cleanly to text input |

## 2. Exact Mounting Points in `apps/web/src/components/Debate.tsx`

1. **Live partial captions slot (`transcript.partial`):**
   - Mount directly **above** `<form className="composer">` inside `.composer-dock > .debate-inner`.
   - Render only when `voiceState === "listening" || voiceState === "finalizing"`, with `aria-live="polite"` and subtle warm-parchment styling.

2. **Push-to-talk control:**
   - Replace the disabled `<button className="voice-chip" disabled>` inside `.composer-left-tools` once `health?.voiceReady === true` (keep the disabled `Voice · Soon` chip when `voiceReady === false` or mic permission is denied).
   - Bind pointer down/up (`onPointerDown` / `onPointerUp` / `onPointerCancel` + keyboard `Space` hold) to send `turn.start` / `turn.end` with a client-generated `turnId`.
   - Only capture microphone via `AudioWorklet` (echo cancellation + mono 16 kHz `linear16` PCM, ~100 ms chunks) while pressed.

3. **Interrupt / barge-in (`Stop` button):**
   - Extend `handleStop()` in `Debate.tsx` so clicking **Stop** (or pressing push-to-talk during `responding`):
     1. Immediately drops queued PCM audio in the browser player.
     2. Sends `reply.stop` tagged with the active `replyId` over the WebSocket.
     3. Aborts any pending HTTP fallback `AbortController` (`controller.current?.abort()`).
   - Track played segments and send `segment.played` (`replyId` + `segmentId`) after each chunk's last sample plays.

4. **Shared TypeScript contract coordination (`packages/shared/src/index.ts`):**
   - Agree with Rajesh & Diva before editing `HealthResponse.voiceReady` (currently literal `false` → `boolean`) and adding WebSocket event union types (`turn.start`, `turn.end`, `turn.text`, `reply.stop`, `segment.played`).

5. **Security guardrail:**
   - Never pass `SARVAM_API_KEY` to `apps/web` or WebSocket subprotocols. All browser audio streams go strictly to Book Tale's own origin WebSocket gateway, which holds the Sarvam credentials server-side.
