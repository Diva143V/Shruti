# Shruti

Socratic Book Debate & Narration Partner (*formerly Book Tale*) for a three-person, five-day Sarvam hackathon.

## Run locally

Install Node.js 22.12 or later, then run:

```sh
npm install
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:3001. Demo mode returns a labelled scripted reply and uses no credits.

For live text replies, copy `.env.example` to `.env` at the repo root, set `SARVAM_MODE=live`, and enter your own `SARVAM_API_KEY`. Restart the API. Keys stay on the backend. Each member should use their own local key.

```sh
npm run typecheck
npm run build
npm start
```

After build, http://localhost:3001 serves the website and API together. The server binds to loopback for local development.

## Ownership

- `apps/web` — member 1 owns UI, accessibility, microphone capture and playback.
- `apps/api` — member 2 owns voice transport, Saaras v4, Bulbul v4 Flash and cancellation.
- `apps/api/src/debate.ts`, `books.ts`, and `packages/shared` — member 3 owns debate prompts, grounding, shared contracts and integration.

Agree on shared contract changes before merging. Use short feature branches and merge working changes daily. The lockfile is committed. Use `npm ci` after cloning.

## Current scope

Working book selection, typed conversations, demo/live backend adapter, validation, error feedback and conversation reset. Book summaries are starter paraphrases awaiting review. Voice, persistent sessions, citations from passages and recap generation remain scheduled work. Live provider calls require credentials and have not been tested. This local starter needs authentication and request limiting before public exposure.

See [five-day plan](docs/hackathon-plan.md), [architecture](docs/architecture-plan.md) and [API research](docs/sarvam-api-research.md).
