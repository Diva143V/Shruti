import pg from "pg";
import { createPostgresPool, runWithTransaction } from "./db.js";
import { lockDownPublicTable } from "./dbUtils.js";
import { GroupMemoryError, type GroupMemoryItem } from "./memory.js";

export interface MemoryWork {
  id: string;
  content: string;
  metadata: Record<string, string>;
  group?: GroupMemoryItem;
  operationId?: string;
  state: "nominated" | "queued" | "submitted" | "blocked" | "failed" | "completed" | "rejected";
}
export interface MemoryBank { items: MemoryWork[]; clearing?: boolean }
export interface MemoryStore {
  read(bank: string): Promise<MemoryBank>;
  inspect<T>(bank: string, action: (state: MemoryBank) => Promise<T>): Promise<T>;
  change<T>(bank: string, update: (state: MemoryBank) => T): Promise<T>;
  pending(): Promise<string[]>;
  finishClear(bank: string, remove: () => Promise<void>): Promise<void>;
  close(): Promise<void>;
}
interface SqlConnection {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export interface MemoryDatabase extends SqlConnection {
  transaction<T>(callback: (connection: SqlConnection) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

// Bank updates serialize across API instances. Only new-bank allocation uses
// the global capacity guard; existing banks never wait for an unrelated bank.
export async function createSqlMemoryStore(db: MemoryDatabase): Promise<MemoryStore> {
  await db.query("CREATE TABLE IF NOT EXISTS book_tale_memory_guard (id integer PRIMARY KEY)");
  await db.query("INSERT INTO book_tale_memory_guard (id) VALUES (1) ON CONFLICT DO NOTHING");
  await db.query("CREATE TABLE IF NOT EXISTS book_tale_memory_banks (bank_id text PRIMARY KEY, data jsonb NOT NULL)");
  await lockDownPublicTable(db, "book_tale_memory_guard");
  await lockDownPublicTable(db, "book_tale_memory_banks");
  return {
    async read(bank) {
      const result = await db.query("SELECT data FROM book_tale_memory_banks WHERE bank_id = $1", [bank]);
      return structuredClone((result.rows[0]?.data as MemoryBank | undefined) ?? { items: [] });
    },
    async inspect(bank, action) {
      return db.transaction(async connection => {
        const result = await connection.query("SELECT data FROM book_tale_memory_banks WHERE bank_id = $1 FOR UPDATE", [bank]);
        return action(structuredClone((result.rows[0]?.data as MemoryBank | undefined) ?? { items: [] }));
      });
    },
    async change(bank, update) {
      return db.transaction(async connection => {
        let result = await connection.query("SELECT data FROM book_tale_memory_banks WHERE bank_id = $1 FOR UPDATE", [bank]);
        if (!result.rows.length) {
          await connection.query("SELECT id FROM book_tale_memory_guard WHERE id = 1 FOR UPDATE");
          // Another process may have created this bank while we waited.
          result = await connection.query("SELECT data FROM book_tale_memory_banks WHERE bank_id = $1 FOR UPDATE", [bank]);
          if (!result.rows.length) {
            const count = await connection.query("SELECT count(*)::integer AS count FROM book_tale_memory_banks");
            if (Number(count.rows[0].count) >= 500) throw new GroupMemoryError("Memory capacity reached.", 429);
          }
        }
        const state = structuredClone((result.rows[0]?.data as MemoryBank | undefined) ?? { items: [] });
        const value = update(state);
        if (state.items.length > 100) throw new GroupMemoryError("Memory bank capacity reached.", 429);
        await connection.query("INSERT INTO book_tale_memory_banks (bank_id, data) VALUES ($1, $2::jsonb) ON CONFLICT (bank_id) DO UPDATE SET data = EXCLUDED.data", [bank, JSON.stringify(state)]);
        return structuredClone(value);
      });
    },
    async pending() {
      const result = await db.query(`SELECT bank_id FROM book_tale_memory_banks WHERE data->>'clearing' = 'true'
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(data->'items') item WHERE item->>'state' IN ('queued', 'submitted'))`);
      return result.rows.map(row => String(row.bank_id));
    },
    async finishClear(bank, remove) {
      await db.transaction(async connection => {
        // DELETE has no provider idempotency key. Serialize it with saves and
        // other deletion workers so a late DELETE cannot erase a newer save.
        const result = await connection.query("SELECT data FROM book_tale_memory_banks WHERE bank_id = $1 FOR UPDATE", [bank]);
        if (!(result.rows[0]?.data as MemoryBank | undefined)?.clearing) return;
        await remove();
        await connection.query("UPDATE book_tale_memory_banks SET data = $2::jsonb WHERE bank_id = $1", [bank, JSON.stringify({ items: [] })]);
      });
    },
    async close() { await db.close?.(); },
  };
}

export async function openPostgresMemoryStoreFromPool(pool: pg.Pool): Promise<MemoryStore> {
  return createSqlMemoryStore({
    query: (sql, params) => pool.query(sql, params),
    transaction: (callback) => runWithTransaction(pool, callback),
  });
}

export async function openPostgresMemoryStore(connectionString: string): Promise<MemoryStore> {
  const pool = createPostgresPool(connectionString);
  try {
    return await createSqlMemoryStore({
      query: (sql, params) => pool.query(sql, params),
      transaction: (callback) => runWithTransaction(pool, callback),
      close: () => pool.end(),
    });
  } catch (error) { await pool.end(); throw error; }
}

// Explicitly ephemeral demo fallback. Production live mode requires Postgres.
export function createEphemeralMemoryStore(): MemoryStore {
  const banks = new Map<string, MemoryBank>();
  const locks = new Map<string, Promise<void>>();
  async function exclusive<T>(bank: string, action: () => Promise<T>): Promise<T> {
    const previous = locks.get(bank);
    let release!: () => void;
    const lock = new Promise<void>(resolve => { release = resolve; });
    locks.set(bank, lock);
    try { await previous; return await action(); }
    finally { release(); if (locks.get(bank) === lock) locks.delete(bank); }
  }
  return {
    async read(bank) { return structuredClone(banks.get(bank) ?? { items: [] }); },
    async inspect(bank, action) { return exclusive(bank, () => action(structuredClone(banks.get(bank) ?? { items: [] }))); },
    async change(bank, update) {
      return exclusive(bank, async () => {
        if (!banks.has(bank) && banks.size >= 500) throw new GroupMemoryError("Memory capacity reached.", 429);
        const state = structuredClone(banks.get(bank) ?? { items: [] });
        const result = update(state);
        if (state.items.length > 100) throw new GroupMemoryError("Memory bank capacity reached.", 429);
        banks.set(bank, state);
        return structuredClone(result);
      });
    },
    async pending() { return [...banks].filter(([, state]) => state.clearing || state.items.some(item => item.state === "queued" || item.state === "submitted")).map(([bank]) => bank); },
    async finishClear(bank, remove) {
      return exclusive(bank, async () => {
        if (!banks.get(bank)?.clearing) return;
        await remove(); banks.set(bank, { items: [] });
      });
    },
    async close() {},
  };
}
