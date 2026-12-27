import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runMigrations, type MigrationQueryable } from "./migrator.js";

function wrapPglite(db: PGlite): MigrationQueryable {
  return {
    query: async (sql, params) => {
      const res = await db.query<Record<string, unknown>>(sql, params);
      return { rows: res.rows };
    },
    exec: async (sql) => db.exec(sql),
  };
}

test("SQL migrations apply cleanly on PGlite, are idempotent, and enable RLS on every table", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const client = wrapPglite(db);

  const first = await runMigrations(client);
  assert.ok(first.applied.includes("0001_core_tables.sql"));
  assert.ok(first.applied.includes("0002_v2_features.sql"));
  assert.equal(first.skipped.length, 0);

  const second = await runMigrations(client);
  assert.equal(second.applied.length, 0);
  assert.deepEqual(second.skipped, first.applied);

  const rls = await db.query<{ tablename: string; rowsecurity: boolean }>(
    `SELECT tablename, rowsecurity
     FROM pg_tables
     WHERE schemaname = 'public' AND tablename LIKE 'book_tale_%'
     ORDER BY tablename`
  );
  assert.ok(rls.rows.length >= 14, `expected >= 14 tables, saw ${rls.rows.length}`);
  for (const row of rls.rows) {
    assert.equal(row.rowsecurity, true, `RLS must be enabled on ${row.tablename}`);
  }
});

test("runMigrations rejects checksum tampering on already-applied migration files", async (t) => {
  const db = new PGlite();
  const dir = await mkdtemp(join(tmpdir(), "shruti-mig-"));
  t.after(async () => {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });

  const file = join(dir, "0001_sample.sql");
  await writeFile(file, "CREATE TABLE public.book_tale_tmp_test (id int PRIMARY KEY);");
  await runMigrations(wrapPglite(db), dir);

  await writeFile(file, "CREATE TABLE public.book_tale_tmp_test (id int PRIMARY KEY, note text);");
  await assert.rejects(() => runMigrations(wrapPglite(db), dir), /checksum mismatch/i);
});

test("runMigrations rolls back failing multi-statement migrations atomically on PGlite", async (t) => {
  const db = new PGlite();
  const dir = await mkdtemp(join(tmpdir(), "shruti-mig-rollback-"));
  t.after(async () => {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  });

  const file = join(dir, "0001_broken.sql");
  await writeFile(
    file,
    "CREATE TABLE public.book_tale_should_rollback (id int PRIMARY KEY); SELECT * FROM public.nonexistent_table;"
  );
  await assert.rejects(() => runMigrations(wrapPglite(db), dir));

  const check = await db.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = 'book_tale_should_rollback'
     ) AS exists`
  );
  assert.equal(check.rows[0]?.exists, false);
});

test("runMigrations acquires and releases a Postgres advisory lock on pool.connect()", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "shruti-mig-lock-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "0001_noop.sql"), "SELECT 1;");

  const calls: string[] = [];
  let released = false;
  const fakeClient = {
    query: async (sql: string) => {
      calls.push(sql.trim().replace(/\s+/g, " "));
      if (sql.includes("SELECT version, checksum")) return { rows: [] };
      return { rows: [] };
    },
    release: () => {
      released = true;
    },
  };
  const fakePool = {
    query: async () => {
      throw new Error("pool.query should not be called directly while holding advisory lock");
    },
    connect: async () => fakeClient,
  } as unknown as MigrationQueryable;

  const result = await runMigrations(fakePool, dir);
  assert.deepEqual(result.applied, ["0001_noop.sql"]);
  assert.equal(released, true);
  assert.ok(calls[0].includes("pg_advisory_lock"));
  assert.ok(calls.some((c) => c === "BEGIN"));
  assert.ok(calls.some((c) => c === "COMMIT"));
  assert.ok(calls.at(-1)?.includes("pg_advisory_unlock"));
});
