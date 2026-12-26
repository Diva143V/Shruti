# Memory operation lifecycle

Set `MEMORY_DATABASE_URL` to a PostgreSQL connection string using the database provider's recommended TLS settings. Keep it in deployment secrets. Startup creates `book_tale_memory_guard` and `book_tale_memory_banks` with `CREATE TABLE IF NOT EXISTS`, so the application role needs table creation rights for first deployment. Subsequent operation needs SELECT, INSERT and UPDATE rights on these tables.

`HINDSIGHT_MODE=live` requires this database and a Hindsight version that accepts client-supplied `operation_id` UUIDs, returns the same UUID, and deduplicates repeated submissions. The application fails startup if the database URL is missing or the database cannot initialize. It never silently falls back to volatile storage in live mode. Confirm stable-operation support on the target Hindsight deployment before enabling live ingestion. A mismatched acknowledgement is persisted as blocked, is never automatically resubmitted, and logs only an error class. The operator must reconcile the provider-side job and correct provider compatibility before repairing the blocked record. This exceptional state blocks deletion because the provider may still be processing it.

Demo mode also persists and recovers when a database is configured. Without it, demo memory is deliberately ephemeral and startup warns about this limitation. Production on Render must use an external database, not its ephemeral filesystem. Embedded PostgreSQL (PGlite) is a test dependency only.

## Saves and approvals

- `POST /api/memory/retain` validates and persists the save before returning `202 { accepted: true, saved: false, queued: true }`. It does not wait for Hindsight extraction. Off mode and empty user content return `saved: false` without creating work.
- Send a stable journal entry ID in the `Idempotency-Key` header (letters, digits, underscores or hyphens, up to 128 characters). Retries with the same identity and retained content count once. Reusing that identity with different retained content returns 409. Requests without a key each create a separate save. Browser caller integration remains part of Phase 2.
- `POST /api/groups/:bookId/review` with approval persists the decision and operation UUID, then returns 202 with `status: pending`. Rejection returns 200. Competing decisions return 409. After extraction succeeds, queue reads show `approved`. Failed operations remain `pending` with `processing: failed`, and an explicit repeat approval starts a new operation against the same document. Provider identity mismatches show `processing: blocked` and require operator reconciliation. A failed approval cannot be changed to rejection while partial remote records may exist.
- A worker runs at startup and every two seconds, reconciling durable intents. Lost submission responses reuse the original UUID. Accepted operations with missing or timed-out status remain pending. Do not manually delete their database rows or replace their UUIDs to force retries, because that loses deduplication guarantees.
- `memoryCount` is the number of completed saved debates. It is independent of the number of extracted facts. It excludes queued/failed saves. Unknown counts return 502. Older records ingested outside this ledger are not counted or recalled until explicitly migrated.

Only hashed owner/group/save identities are stored as identifiers. Saved content contains bounded user stances and notes, never assistant messages or whole conversation objects. This is still private reader data: protect database access and backups accordingly. Recall requires explicit `saveId` metadata tied to a completed ledger entry. Deployments that omit recall metadata fail closed rather than misattribute or expose partial records. Live reflection waits until all submitted work in that bank resolves successfully, then holds a bank row lock while reflecting to prevent new ingestion from entering that snapshot. The provider may expose partially extracted records before completion. A blank or timed-out reflection of a nonempty ledger returns a safe 502.

## Deletion and capacity

Reader deletion returns 409 while writes are pending. Once deletion starts, new saves are blocked. A database row lock serializes provider deletion with other deletion workers and saves. If deletion fails or the process restarts, the durable clearing marker causes an automatic retry. Errors return a safe 502 response, never upstream bodies or URLs.

Both durable and demo stores cap banks at 500 and records per bank at 100. Capacity returns 429 and never evicts unresolved work. Reader deletion empties a bank; bank slots remain allocated. Review resolved group records and provision a deliberate retention/migration policy before raising these hackathon limits.

## Live Hindsight Cloud integration

Set `HINDSIGHT_MODE=live`, `HINDSIGHT_API_URL=https://api.hindsight.ai`, and `HINDSIGHT_API_KEY` (kept strictly in deployment secrets / root `.env`). Verified against Hindsight Cloud (`api.hindsight.ai`):

- `POST /v1/default/banks/:bank/memories` accepts and echoes client-supplied `operation_id` UUIDs with async extraction (`completed` typically within 5–15 seconds).
- `POST /v1/default/banks/:bank/memories/recall` returns `document_id` on both raw world facts and consolidated observations (where `metadata` may be `null`). Recall attribution matches `metadata.saveId || documentId` against completed ledger entries and enriches missing `bookId`/`bookTitle` metadata from the ledger.
- `DELETE /v1/default/banks/:bank/memories` returning `404` (bank not yet created remotely) is treated as already cleared.
- Text debate, voice debate, Brief Me group tensions (with cache invalidation after durable approval), and Journal reflection/review queue are all integrated end-to-end. The Journal review queue polls up to 30 seconds after approval while Hindsight Cloud finishes extracting.

Run `npm test` and `npm run build`. Tests cover HTTP contracts, SQL persistence and races, uncertain submissions, provider completion before local commit, failed-operation retry, count identity, metadata/document attribution, deletion recovery and request timeouts.
