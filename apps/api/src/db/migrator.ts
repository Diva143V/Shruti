import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import type pg from "pg";
import { lockDownPublicTable } from "../dbUtils.js";

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export interface MigrationQueryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  exec?(sql: string): Promise<unknown>;
  connect?: pg.Pool["connect"];
}

const DEFAULT_MIGRATIONS_DIR = fileURLToPath(new URL("./migrations", import.meta.url));
const MIGRATION_LOCK_KEY = "book_tale_schema_migrations";

function checksumSql(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
}

async function applyMigrationsWithExecutor(
  executor: {
    query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
    exec?(sql: string): Promise<unknown>;
  },
  migrationsDir: string,
  transactional: boolean
): Promise<MigrationResult> {
  await executor.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await lockDownPublicTable(executor, "public.book_tale_schema_migrations");

  const existingResult = await executor.query(
    `SELECT version, checksum FROM public.book_tale_schema_migrations ORDER BY version ASC`
  );
  const existing = new Map<string, string>();
  for (const row of existingResult.rows) {
    existing.set(String(row.version), String(row.checksum));
  }

  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const sql = await readFile(join(migrationsDir, file), "utf8");
    const checksum = checksumSql(sql);
    const previous = existing.get(file);
    if (previous) {
      if (previous !== checksum) {
        throw new Error(
          `Migration checksum mismatch for ${file}. Do not edit already-applied migrations.`
        );
      }
      skipped.push(file);
      continue;
    }

    const apply = async () => {
      if (typeof executor.exec === "function") {
        await executor.exec(sql);
      } else {
        await executor.query(sql);
      }
      await executor.query(
        `INSERT INTO public.book_tale_schema_migrations (version, checksum) VALUES ($1, $2)`,
        [file, checksum]
      );
    };

    if (transactional) {
      if (typeof executor.exec === "function") {
        await executor.exec("BEGIN");
      } else {
        await executor.query("BEGIN");
      }
      try {
        await apply();
        if (typeof executor.exec === "function") {
          await executor.exec("COMMIT");
        } else {
          await executor.query("COMMIT");
        }
      } catch (error) {
        if (typeof executor.exec === "function") {
          await executor.exec("ROLLBACK").catch(() => {});
        } else {
          await executor.query("ROLLBACK").catch(() => {});
        }
        throw error;
      }
    } else {
      await apply();
    }
    applied.push(file);
  }

  return { applied, skipped };
}

export async function runMigrations(
  pool: MigrationQueryable,
  migrationsDir = DEFAULT_MIGRATIONS_DIR
): Promise<MigrationResult> {
  if (typeof pool.connect === "function") {
    const client = await pool.connect();
    let locked = false;
    try {
      await client.query(`SELECT pg_advisory_lock(hashtext($1))`, [MIGRATION_LOCK_KEY]);
      locked = true;
      return await applyMigrationsWithExecutor(client, migrationsDir, true);
    } finally {
      if (locked) {
        await client.query(`SELECT pg_advisory_unlock(hashtext($1))`, [MIGRATION_LOCK_KEY]).catch(() => {});
      }
      client.release();
    }
  }

  return applyMigrationsWithExecutor(pool, migrationsDir, typeof pool.exec === "function");
}
