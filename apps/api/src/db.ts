import pg from "pg";

/**
 * Normalizes Supabase Postgres URLs so pg v8.23+ connects cleanly with TLS
 * (plain ?sslmode=require triggers SELF_SIGNED_CERT_IN_CHAIN without uselibpqcompat).
 */
export function normalizeDatabaseUrl(connectionString: string): string {
  const trimmed = connectionString.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }
  const isSupabase =
    parsed.hostname.endsWith(".supabase.co") ||
    parsed.hostname.endsWith(".pooler.supabase.com");
  if (
    isSupabase &&
    parsed.searchParams.get("sslmode") === "require" &&
    !parsed.searchParams.has("uselibpqcompat")
  ) {
    parsed.searchParams.set("uselibpqcompat", "true");
  }
  return parsed.toString();
}

export function createPostgresPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString: normalizeDatabaseUrl(connectionString),
    max: 5,
    connectionTimeoutMillis: 6000,
    statement_timeout: 8000,
    idleTimeoutMillis: 30_000,
  });
  pool.on("error", (err) => {
    const code = (err as { code?: string })?.code ?? "DatabaseError";
    console.warn(`Database connection error (${code}).`);
  });
  return pool;
}

export async function runWithTransaction<T>(
  pool: pg.Pool,
  callback: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  // Support single-connection test shims (e.g., PGlite wrappers exposing only query()).
  if (typeof (pool as { connect?: unknown }).connect !== "function") {
    await pool.query("BEGIN");
    try {
      const result = await callback(pool as unknown as pg.PoolClient);
      await pool.query("COMMIT");
      return result;
    } catch (error) {
      await pool.query("ROLLBACK").catch(() => {});
      throw error;
    }
  }
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackErr) {
      broken = rollbackErr instanceof Error ? rollbackErr : new Error(String(rollbackErr));
    }
    throw error;
  } finally {
    client.release(broken);
  }
}
