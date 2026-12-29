# Shruti

Shruti is a voice-first reading and debate companion. Pick a book, read or listen to it, then challenge one of its central claims. An AI debate partner argues from the author’s perspective, draws on the available passages, and asks a follow-up that tests your reasoning.

The name comes from the Sanskrit *śruti*, meaning “that which is heard.” In Shruti, you hear a book read aloud, speak your own interpretation, and listen to a reply that gives you something new to think about.

Built as Book Tale by a three-person team during a five-day Sarvam hackathon.

## What you can do

1. **Find a book or upload a PDF.** The library covers classics, modern books, and Indian sacred texts. In **My uploads**, Shruti can group detected research papers under **Research papers**, and you can create your own sections. Upload text-based PDFs up to 20 MB and 600 pages.
2. **Read or listen.** Open a companion story or an available classic edition, turn pages by hand, or let narration advance them. The Sacred Texts reader brings in chapter indexes and available verse text, transliteration, and translations from Viśvarūpa. The separate reader supports side-by-side translation where available.
3. **Debate a claim.** Speak into the microphone or type an objection. Shruti responds from the selected book’s point of view and can cite relevant passages when supporting evidence is available. Try it with *On Liberty* by asking when society should be allowed to limit individual freedom.
4. **Keep what you learn.** Save a debate and your notes in the Journal, review ideas with spaced-repetition flashcards in **Cards**, and explore connections between books and themes in **Graph**.

## How a voice debate works

```mermaid
flowchart LR
    Voice["Spoken objection"] --> STT["Saaras v4<br/>Speech to text"]
    STT --> Gateway["Shruti API<br/>Book context and recent turns"]
    Text["Typed objection"] --> Gateway
    Gateway --> Chat["Sarvam 105B Conversations<br/>Debate reply"]
    Chat --> Captions["Text in the debate"]
    Chat --> TTS["Bulbul v4 Flash<br/>Default voice model"]
    TTS --> Audio["Spoken reply"]
```

The React app sends voice turns to an Express WebSocket gateway. The backend combines the transcript or typed objection with the selected thesis, available evidence, and recent dialogue. It streams the reply back as text and, in live voice mode, as speech. For an uploaded PDF, the API extracts text and retrieves relevant passages so the debate can point back to the document.

## Run locally

Use Node.js 22.12 or later and run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open the [homepage](http://localhost:5173/) or go straight to the [library](http://localhost:5173/app/#/library). Vite serves the frontend and proxies API and WebSocket requests to Express on port 3001. The default demo mode runs scripted debates without Sarvam credentials or credits.

### Enable live services

Copy [`.env.example`](.env.example) to `.env` in the repository root, configure the services you need, and restart the API.

| Configuration | What it enables |
| --- | --- |
| `SARVAM_MODE=live` and `SARVAM_API_KEY` | Live transcription, AI replies, and narration. Live requests use Sarvam credits. |
| `MEMORY_DATABASE_URL` | PostgreSQL persistence for journal entries, uploads, progress, flashcards, and memory operations. Supabase Postgres can provide this connection. |
| `HINDSIGHT_MODE=demo` | Sample cross-book memory and group memory review. |
| `HINDSIGHT_MODE=live` | Live cross-book memory with `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`, and `MEMORY_DATABASE_URL`. |

Keep credentials in your local `.env` or deployment secrets. Without PostgreSQL, the journal falls back to browser storage and uploads use the API server’s filesystem. [Memory setup and review workflow](docs/memory-operations.md)

## Repository layout

| Path | Responsibility |
| --- | --- |
| [`apps/web`](apps/web) | React and Vite landing page, library, readers, debate, Journal, Cards, and Graph. |
| [`apps/api`](apps/api) | Express API, WebSocket voice gateway, Sarvam integrations, PDF extraction, and persistence. |
| [`packages/shared`](packages/shared) | TypeScript contracts shared by the frontend and API. |
| [`docs`](docs) | Architecture, integration, and deployment notes. |

These commands run the tests, build the project, and serve the compiled app.

```sh
npm test
npm run build
npm start
```

Express serves the built website and API together at [localhost:3001](http://localhost:3001/) by default. Check [`/api/health`](http://localhost:3001/api/health) for service status.

[Architecture](docs/ARCHITECTURE_V2.md) · [Sarvam integration](docs/sarvam-api-research.md) · [Sacred Texts reader](docs/sacred-reader.md) · [Render configuration](render.yaml)
