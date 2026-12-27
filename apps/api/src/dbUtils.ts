import { createHash } from "node:crypto";

export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<unknown>;
}

export function hashOwner(owner: string): string {
  return createHash("sha256").update(owner.trim()).digest("hex");
}

/**
 * Serializes JSON safely for Postgres jsonb by stripping \u0000 escapes and
 * lone UTF-16 surrogates produced by malformed PDF font tables.
 */
export function stripNullBytesJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll("\\u0000", "")
    .replace(/\\u[dD][89abAB][0-9a-fA-F]{2}(?!\\u[dD][cdefCDEF][0-9a-fA-F]{2})/g, "")
    .replace(/(?<!\\u[dD][89abAB][0-9a-fA-F]{2})\\u[dD][cdefCDEF][0-9a-fA-F]{2}/g, "");
}

/**
 * Enables Row Level Security and revokes PostgREST/public access so Supabase
 * anon/authenticated keys cannot read or mutate backend-owned tables.
 */
export async function lockDownPublicTable(db: Queryable, qualifiedTable: string): Promise<void> {
  if (!/^(?:public\.)?[a-z_][a-z0-9_]*$/.test(qualifiedTable)) {
    throw new Error(`Unsafe table identifier: ${qualifiedTable}`);
  }
  await db.query(`ALTER TABLE ${qualifiedTable} ENABLE ROW LEVEL SECURITY`);
  await db.query(`REVOKE ALL ON ${qualifiedTable} FROM PUBLIC`);
  await db.query(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON ${qualifiedTable} FROM anon;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON ${qualifiedTable} FROM authenticated;
      END IF;
    END
    $$;
  `);
}
