# Rajesh Ticket — Cloud Deployment, Live Hindsight Check & Smoke Ops (Solo)

**Owner:** Rajesh (Member 2)  
**Branch:** `feat/deploy-and-ops` (off `main` at `b1fb65e` or newer)  
**Depends on:** **Nobody** (completely independent from Billi Billa's voice/UI slice and Diva's pilot cards/eval)  
**Owned files:**
- `render.yaml`
- `.env.example`
- `apps/api/scripts/smoke-deploy.ts` (NEW)
- `docs/day4-deploy-and-hindsight-ops.md` (NEW)

**No-overlap guarantee:** Do **not** edit `packages/shared/src/index.ts`, `apps/web/*`, `apps/api/src/app.ts`, `apps/api/src/index.ts`, `apps/api/src/books.ts`, `apps/api/src/debate.ts`, `apps/api/src/debate.test.ts`, or `eval/*`.

> **Rule #1 — Always test with live Sarvam API.**  
> Use `SARVAM_MODE=live` for production smoke verification. Never commit `.env`, `SARVAM_API_KEY`, `HINDSIGHT_API_KEY`, `MEMORY_DATABASE_URL`, or paste real credentials into docs/logs.

---

## Step 1 — Deploy `main` to Render Free (`HINDSIGHT_MODE=demo` First)

1. Connect `chvnagarjunababu14-boop/Socratic-BookTale` (`main`) on Render using [render.yaml](../render.yaml).
2. Set secret env vars in the Render dashboard only:
   - `SARVAM_API_KEY` (select the team's chosen demo/deploy account)
   - Leave `HINDSIGHT_MODE=demo` initially (safe ephemeral mode — zero external DB required to verify core site first).
3. Verify build (`npm ci && npm run build`) and boot (`npm start`) succeed cleanly.
4. Measure and record:
   - Cold-start wake time from Render free-tier sleep
   - Health check response (`GET /api/health` → `200`, `mode: "live"`, `memoryMode: "demo"`)

---

## Step 2 — Reusable Deployment Smoke Script (`apps/api/scripts/smoke-deploy.ts`)

Write a zero-new-dependency CLI smoke script (`npx tsx apps/api/scripts/smoke-deploy.ts --url <base-url>`) that tests a local or deployed URL end-to-end with **strictly bounded live calls** and logs timings/status codes only (never keys, cookies, or transcripts):
1. `GET /api/health` → verifies `200`, `status: "ok"`, `mode`, `memoryMode` (accepts `voiceReady` as either `true` or `false`).
2. `POST /api/debate` (*On Liberty*, 1 turn) → verifies `200`, non-empty reply, latency ms.
3. `POST /api/digest` (*On Liberty*, called **twice**) → verifies `200`, `segments.length > 0`, and **2nd call returns `cached: true`** (confirms no repeat Sarvam credit burn).
4. `POST /api/recap` (1 alternating exchange) → verifies `200`, non-empty `readerPosition`, `strongestCounterargument`, `openQuestion` ending in `?`.
5. `POST /api/memory/retain` (with `Idempotency-Key`) → verifies `202` non-blocking response + `DELETE /api/memory` clean isolation (two cookie jars).
6. `POST /api/groups/nominate` (`281`-char input rejected `400`; valid input `201`) → `POST /api/groups/on-liberty/review` (`202` or `200`) → `GET /api/groups/on-liberty/queue` + UUID rejection (`400`) on `GET /api/groups/<uuid>/digest`.
7. Synthetic PDF upload/validation check (reject invalid PDF with `422`, confirm clean `404` on unknown cover/book delete).

---

## Step 3 — Postgres + Real Hindsight Cloud Compatibility Check

Do **not** flip `HINDSIGHT_MODE=live` in Render until these pass:
1. Provision a free-tier PostgreSQL DB (Neon or Supabase) and set `MEMORY_DATABASE_URL` in Render secrets (and locally in `.env` for testing only).
2. Restart with `HINDSIGHT_MODE=demo` + `MEMORY_DATABASE_URL`:
   - Confirm `book_tale_memory_guard` and `book_tale_memory_banks` tables initialize cleanly on startup.
   - Save a debate → restart server → verify `GET /api/memory/reflect` still reports `memoryCount: 1` (restart recovery verified).
3. If a Hindsight Cloud account/key is available, test `HINDSIGHT_MODE=live` against the real endpoint and verify **both** strict assumptions from `docs/memory-operations.md`:
   - `POST /v1/default/banks/{bank_id}/memories` with client-supplied `operation_id` echoes the **exact** same `operation_id` back (otherwise requests become `blocked`).
   - `POST /v1/default/banks/{bank_id}/memories/recall` echoes `metadata.saveId` so completed-ledger filtering returns recalled stances (not `[]`).
4. Update `render.yaml` / `.env.example` notes ONLY if any default env guidance needs clarifying (keep secrets `sync: false`).

---

## Step 4 — Record Findings (`docs/day4-deploy-and-hindsight-ops.md`)

Write a concise ops doc covering:
- Live Render URL, region, cold-start time, and `smoke-deploy.ts` pass table with latencies
- Whether `MEMORY_DATABASE_URL` (Postgres) is wired & restart-tested
- Whether target Hindsight deployment passed `operation_id` + `metadata.saveId` compatibility (recommendation: keep `demo` + Postgres or switch to `live`)
- Exact rollback / env-flip steps (1 line: `HINDSIGHT_MODE=demo` + redeploy)
- Re-run instructions for `smoke-deploy.ts`

---

## Definition of Done

```powershell
npx tsx apps/api/scripts/smoke-deploy.ts --url http://localhost:3001
npx tsx apps/api/scripts/smoke-deploy.ts --url <render-url>
npm run build
```

- [ ] Render Free live deployment is up and healthy (`SARVAM_MODE=live`)
- [ ] `apps/api/scripts/smoke-deploy.ts` passes locally and against Render (including 2nd digest `cached: true`)
- [ ] Postgres restart recovery verified (`MEMORY_DATABASE_URL`) and Hindsight Cloud `operation_id` / `metadata.saveId` compatibility documented
- [ ] `docs/day4-deploy-and-hindsight-ops.md` committed with metrics & rollback notes (zero secrets)
- [ ] PR opened into `main` with zero conflicts against Billi Billa or Diva
