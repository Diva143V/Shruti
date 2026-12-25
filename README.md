# Shruti

Shruti is a Socratic book debate and narration partner, originally built as Book Tale for the Sarvam hackathon. Pick a book, listen to a short digest, and defend your interpretation against an AI that argues from the author's perspective. You can speak or type, then save the debate and your notes in a reading journal.

## Quick start

Use Node.js 22.12 or later. From the repository root:

```sh
npm ci
npm run dev
```

Open [the local app](http://localhost:5173). Vite proxies API and WebSocket requests to Express on port 3001. The default demo mode supports scripted debates without Sarvam credentials.

Try **Library → On Liberty** to open its narrated companion story, switch to **Read** for side-by-side translation and code-switching, or click **Start debate** to argue with the author's perspective. The library also accepts text-based PDFs up to 20 MB. Uploaded PDFs are readable page by page, and debate replies can cite the passages they use.

## Live voice and persistence

Copy [`.env.example`](.env.example) to `.env` in the repository root. Set the options you need and restart the API.

| Setting | What it enables |
| --- | --- |
| `SARVAM_MODE=live` and `SARVAM_API_KEY` | Live debate and voice. Saaras v4 transcribes speech, Sarvam 105B Conversations generates replies, and Bulbul reads them aloud. The default voice model is Bulbul v4 Flash. Live requests use credits. |
| `MEMORY_DATABASE_URL` | PostgreSQL persistence for journal entries and uploaded books, plus durable memory operations when memory is enabled. Supabase Postgres can provide this connection. |
| `HINDSIGHT_MODE=demo` | Demo cross-book memory and group memory review. Use a database connection to preserve memory across restarts. |
| `HINDSIGHT_MODE=live` | Live Hindsight memory. Configure `HINDSIGHT_API_URL`, `HINDSIGHT_API_KEY`, and `MEMORY_DATABASE_URL`. |

Keep credentials in your local `.env` or deployment secrets. Without PostgreSQL, the journal uses browser storage and uploads are stored on the API server's filesystem. The curated book catalog and voice options are served from code. Group memory is available for curated books and includes a review step before shared arguments enter memory. [Memory setup and operation lifecycle](docs/memory-operations.md)

## Repository layout

| Path | Responsibility |
| --- | --- |
| [`apps/web`](apps/web) | React and Vite interface for the library, companion stories (`#/story/:id`), **Read & Narrate** reader/translator (`#/read/:id`), PDF uploads, voice and text debates, and journal. |
| [`apps/api`](apps/api) | Express API and WebSocket voice gateway, including PDF extraction, bounded page reading, Sarvam translation/code-switching (`mayura:v1`, `sarvam-translate:v1`, prompt adaptation), debate grounding, and persistence. |
| [`packages/shared`](packages/shared) | TypeScript contracts shared by the web app and API. |
| [`docs`](docs) | Architecture, integration research, and operational notes. |

## Verify and run the production build

```sh
npm test
npm run build
npm start
```

The build runs TypeScript checks and builds the frontend. After startup, Express serves the website and API together at [localhost:3001](http://localhost:3001). Use [`/api/health`](http://localhost:3001/api/health) to check the service. The [Render configuration](render.yaml) defines the build, start, and health check commands for deployment.

Built by a three-person team during a five-day Sarvam hackathon. [Architecture notes](docs/architecture-plan.md) · [Sarvam integration notes](docs/sarvam-api-research.md)
