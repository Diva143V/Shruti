# Socratic Book Debate Partner

## Problem and product goal

Reading alone gives readers few chances to test a book's thesis against a thoughtful defense. This app lets a reader challenge one claim aloud, hear the strongest defense supported by the book, and answer a question that tests an assumption or asks what evidence would change their mind.

The agent takes the author's position as presented in the selected book. The interface labels the speaker **AI debate partner**, and the voice uses a standard Bulbul persona. A useful turn identifies the reader's objection fairly, offers one focused counterargument or concession, and ends with one Socratic question. When the book leaves the issue open, the agent says so and labels any inference as an interpretation.

## MVP decisions

| Area | First release |
| --- | --- |
| Books | Three curated nonfiction titles, each with a reviewed thesis, 3–5 debatable claims and supporting references. The reader selects a book and a claim instead of writing a prompt from scratch. |
| Interaction | Browser-based push-to-talk with live captions, a text input fallback, a stop control, and up to a 12-turn debate (`MAX_MESSAGES = 24`; originally targeted 4–6 turns for MVP). Pressing to speak can interrupt the agent. |
| Languages | English default (`en-IN`) with 11 supported Indic languages across voice and translation (`hi-IN`, `bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, `te-IN`). |
| Output | A spoken reply of roughly 2–4 sentences per turn, with a transcript and supporting references. End with a short text recap of the reader's position, the strongest counterargument, and an open question. |
| Storage | Versioned book cards in the repository. Keep active sessions in server memory for the initial demo. Recaps can be read or copied within the session. |

Free-form book uploads, a searchable catalog, hands-free turn detection, and saved sessions are later extensions. Start with books whose relevant passages the team can use and verify.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>Book picker, microphone, captions, audio player"]
    A["Voice gateway<br/>Session state, turn coordination, cancellation"]
    K["Versioned book cards<br/>Claims, evidence, references"]
    S["Saaras v4<br/>Speech recognition"]
    L["Sarvam 105B Conversations<br/>Debate reasoning"]
    T["Bulbul v4 Flash<br/>Speech synthesis"]
    B <-->|"WebSocket events and PCM audio"| A
    A --> K
    A <-->|"Realtime WebSocket"| S
    A <-->|"Streaming chat completions"| L
    A <-->|"TTS WebSocket"| T
```

Use React and TypeScript in the browser and a long-running Node.js and TypeScript service for HTTP and WebSockets. Serve both behind one HTTPS origin. The browser obtains the book list over HTTP and opens one WebSocket per active debate. The gateway owns the Sarvam connections, API keys, history, and timeouts. A single service and local book-card files are enough for the demo. Add shared storage only when sessions need persistence or must move between server instances.

| Stage | Sarvam integration |
| --- | --- |
| Speech recognition | `saaras:v4` on `wss://api.sarvam.ai/speech-to-text-realtime/ws`. Start with mono 16 kHz `linear16`, `mode=transcribe`, and `endpointing=manual`. Forward partials to captions and send only the finalized user turn to the dialogue model. Supply book-specific names as keyterms. [Realtime STT documentation](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming) |
| Debate reasoning | `sarvam-105b-conversations` on `POST /v2/chat/completions` with `stream: true`. The gateway assembles the messages for each call, including the book context, the latest objection, and recent turns. The conversational model has a 32K context window, so bound the evidence and history before sending. [Model documentation](https://docs.sarvam.ai/api/token-factory/models/sarvam-105b) · [Chat completions documentation](https://docs.sarvam.ai/api/token-factory/chat-completions) |
| Speech synthesis | `bulbul:v4-flash` on `wss://api.sarvam.ai/text-to-speech/ws` with the model and `send_completion_event=true` in the query string. Configure a compatible persona and stream `linear16` at 24 kHz. Send and flush one complete sentence at a time, using the completion event to delimit its audio before sending the next sentence. The gateway decodes the provider's chunks and forwards binary frames to the browser. [TTS WebSocket reference](https://docs.sarvam.ai/api-reference/text-to-speech/stream) · [Bulbul model documentation](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) |

## Grounding the debate

A book card contains its title, author, edition, thesis, debatable claims, transcriber keyterms, and evidence records. Each evidence record has a stable ID, a reviewed paraphrase, a chapter or section, and a page when the edition supports one. Record any limits or concessions the author makes. The selected claim and its evidence fit in one prompt, so the MVP uses a direct lookup. Pin the card version when the reader starts a debate.

Give the dialogue model four inputs each turn: the debate instructions, the selected claim and supporting evidence, recent dialogue, and the reader's latest objection. The instructions ask it to restate the objection fairly, defend the strongest relevant claim, and ask one question that advances the debate. Treat book excerpts and transcripts as data. If the reader disputes a term or the transcript is ambiguous, ask for clarification. If evidence is thin, describe the limits of the argument.

Have the model respond in plain spoken prose free of URLs and markdown. The API runs post-hoc verification (`apps/api/src/grounding.ts`) against retrieved passages to flag unverified page citations, mismatched verbatim quotes, insufficient evidence, and sycophancy. Spoken replies split into sentences cleanly and stream into Bulbul without hardcoding an arbitrary evidence ID onto every sentence. *(Note: an earlier MVP draft considered newline-delimited `{text, evidenceIds}` JSON records per sentence; the shipped design uses plain prose + post-hoc verification to keep streaming latency and reliability high.)*

Example for a fictional book whose thesis is that quiet, uninterrupted time improves judgment:

> **Reader:** Waiting for quiet seems unrealistic when a team needs fast decisions.  
> **Partner:** Speed matters when delay has a real cost. The book's argument is strongest for decisions where a rushed mistake is expensive to reverse. Which decisions on your team meet that condition?

## One live turn

1. The reader selects a claim. The gateway creates the session, loads the book card, and opens the speech connections. The UI shows the selected claim and a question to begin.
2. On press, the browser captures microphone audio with echo cancellation and an AudioWorklet, resamples to 16 kHz mono PCM, and sends frames in order. The gateway sends `speech_start` before the first frame. On release it forwards the remaining frames, then sends `speech_end`. Keep capture active only while the reader is speaking.
3. The gateway displays partials live and collects the final transcript for that turn. Blank or missing final text gets a retry or typed-input prompt. One accepted reader turn triggers one model request.
4. The gateway streams validated reply segments into Bulbul. Each flush completion tells the browser where that segment's audio ends. The browser resamples audio to its output device rate, plays through a bounded queue, and acknowledges each segment after its last sample plays.
5. Stop or a new press drops queued audio immediately. The gateway aborts the LLM request, discards late audio from that turn, and resets any TTS socket with pending audio before reusing it. Tag audio and events with a reply ID so a cancelled reply cannot resume. The UI marks interrupted replies, and future prompt history includes only fully played segments from an interrupted voice reply.
6. On demand or after the final round, generate a text recap from the stored dialogue. Mention commitments and open questions supported by the transcript.

Use a per-session state machine with `ready → listening → finalizing → responding → ready`, plus interruption and error transitions. Generation and playback can overlap within `responding`. Keep the finalized user turn available for an explicit retry on model failure. On TTS failure, render the reply as text. On session disconnect, close provider sockets and tell the reader the demo session has ended.

The browser sends JSON control events for `turn.start`, `turn.end`, `turn.text`, `reply.stop`, and `segment.played`. The gateway sends transcript updates, reply segments, segment boundaries, and status updates. Browser-to-gateway PCM frames belong to the open reader turn. Gateway-to-browser PCM frames carry the reply and segment IDs. Use a client-generated turn ID to discard duplicate submissions, and key segment acknowledgements by reply and segment IDs.

## Data and operations

- **Book card** includes the version, author, title, edition, thesis, claims and evidence records.
- **Debate session** includes the book version, selected claim, language, state, message history and last active time.
- **Turn** includes the finalized user text, reply segments, resolved evidence IDs and completion status. Store playback acknowledgements at segment boundaries so interruptions can be reflected accurately.
- Keep raw audio transient. Set an idle timeout on active sessions, expire their history in memory, and disclose that Sarvam processes audio and text. Keep API keys server-side and validate browser origins, message sizes and session ownership. Record timings, byte counts and error classes without transcripts or credentials.
- Track concurrency and vendor quota failures. Bound input duration, output length and audio queues. Measure speech-end to first playback at the browser, then break it down into STT finalization, first valid model segment, synthesis, and playback buffering.

## Build order and acceptance criteria

| Milestone | Deliverable and check |
| --- | --- |
| 1. Grounded text debate | One reviewed book card and a 4–6 turn typed debate. Review 20 scripted turns across direct objections, edge cases, weak evidence, and requests for citations. Check position fidelity, evidence support, and question quality. |
| 2. Speech loop | Smoke-test all three Sarvam APIs with the project account and verify negotiated PCM formats. Finish one end-to-end English debate with captions, spoken replies, and a recap. |
| 3. Turn control | Exercise interruption during generation and playback, blank transcripts, a duplicate release event, socket loss, and provider errors. Verify that late audio never plays and that accepted user turns are not duplicated. |
| 4. Pilot | Add two more reviewed cards and run three target-browser sessions, including laptop speakers and headphones. Initial targets are median under 2 seconds from release to first playback and p95 under 4 seconds on the demo network. Treat those as design goals and adjust from measurements. |

The MVP is ready for a demo when a reader can make a spoken objection, hear a book-grounded defense and a focused follow-up, interrupt or answer it, and leave with a recap that reflects what they actually argued. The [Sarvam API research](sarvam-api-research.md) captures provider contracts and checks for the first live integration.
