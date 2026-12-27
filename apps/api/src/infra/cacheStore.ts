import { Redis } from "ioredis";
import { logger } from "../observability/logger.js";
import { metrics } from "../observability/metrics.js";

export interface CacheEntryStats {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
  backend?: "memory" | "redis";
}

export interface CacheStore<V = unknown> {
  get(key: string): V | undefined;
  set(key: string, value: V, ttlMs?: number): void;
  delete(key: string): boolean;
  deleteByPrefix(prefix: string): number;
  clear(): void;
  stats(): CacheEntryStats;
}

export interface AsyncCacheStore<V = unknown> {
  readonly backend: "memory" | "redis";
  get(key: string): Promise<V | undefined>;
  set(key: string, value: V, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  deleteByPrefix(prefix: string): Promise<number>;
  clear(): Promise<void>;
  close(): Promise<void>;
  stats(): CacheEntryStats;
}

interface LruRecord<V> {
  value: V;
  expiresAt?: number;
}

export interface MemoryCacheOptions {
  name: string;
  maxEntries: number;
  defaultTtlMs?: number;
  now?: () => number;
}

export function createMemoryCacheStore<V>(options: MemoryCacheOptions): CacheStore<V> {
  const maxEntries = Math.max(1, options.maxEntries);
  const defaultTtlMs = options.defaultTtlMs;
  const now = options.now ?? (() => Date.now());
  const store = new Map<string, LruRecord<V>>();
  let hits = 0;
  let misses = 0;
  let evictions = 0;

  const isExpired = (rec: LruRecord<V>, ts: number) =>
    rec.expiresAt !== undefined && rec.expiresAt <= ts;

  const pruneExpired = (ts: number) => {
    for (const [key, rec] of store) {
      if (isExpired(rec, ts)) {
        store.delete(key);
        evictions += 1;
      }
    }
  };

  return {
    get(key) {
      const rec = store.get(key);
      if (!rec) {
        misses += 1;
        metrics.recordCacheAccess(options.name, false);
        return undefined;
      }
      if (isExpired(rec, now())) {
        store.delete(key);
        evictions += 1;
        misses += 1;
        metrics.recordCacheAccess(options.name, false);
        return undefined;
      }
      // Move to MRU position.
      store.delete(key);
      store.set(key, rec);
      hits += 1;
      metrics.recordCacheAccess(options.name, true);
      return rec.value;
    },
    set(key, value, ttlMs) {
      const ts = now();
      const effectiveTtl = ttlMs ?? defaultTtlMs;
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= maxEntries) {
        pruneExpired(ts);
        while (store.size >= maxEntries) {
          const oldest = store.keys().next().value;
          if (oldest === undefined) break;
          store.delete(oldest);
          evictions += 1;
        }
      }
      store.set(key, {
        value,
        expiresAt: effectiveTtl !== undefined && effectiveTtl > 0 ? ts + effectiveTtl : undefined,
      });
    },
    delete(key) {
      return store.delete(key);
    },
    deleteByPrefix(prefix) {
      let removed = 0;
      for (const key of [...store.keys()]) {
        if (key.startsWith(prefix)) {
          store.delete(key);
          removed += 1;
        }
      }
      return removed;
    },
    clear() {
      store.clear();
    },
    stats() {
      return { size: store.size, maxEntries, hits, misses, evictions, backend: "memory" };
    },
  };
}

export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs?: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  scan(
    cursor: string,
    matchToken: "MATCH",
    pattern: string,
    countToken: "COUNT",
    count: number
  ): Promise<[string, string[]]>;
  quit(): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
}

export interface RedisCacheOptions {
  name: string;
  redisUrl?: string;
  client?: RedisClientLike;
  keyPrefix?: string;
  defaultTtlMs?: number;
  maxFallbackEntries?: number;
}

export function createRedisCacheStore<V>(options: RedisCacheOptions): AsyncCacheStore<V> {
  const prefix = options.keyPrefix ?? `shruti:${options.name}:`;
  const defaultTtlMs = options.defaultTtlMs;
  const fallback = createMemoryCacheStore<V>({
    name: `${options.name}_fallback`,
    maxEntries: options.maxFallbackEntries ?? 256,
    defaultTtlMs,
  });

  let ownsClient = false;
  let client: RedisClientLike;
  if (options.client) {
    client = options.client;
  } else if (options.redisUrl) {
    const redis = new Redis(options.redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    redis.on("error", (err) => {
      logger.warn("cache.redis.error", {
        cache: options.name,
        error: err instanceof Error ? err.message : String(err),
      });
    });
    ownsClient = true;
    client = {
      get: (key) => redis.get(key),
      set: (key, value, ttlMs) =>
        ttlMs !== undefined && ttlMs > 0
          ? redis.set(key, value, "PX", Math.round(ttlMs))
          : redis.set(key, value),
      del: (...keys) => redis.del(...keys),
      scan: (cursor, matchToken, pattern, countToken, count) =>
        redis.scan(cursor, matchToken, pattern, countToken, count),
      quit: () => redis.quit(),
    };
  } else {
    throw new Error("createRedisCacheStore requires either redisUrl or client.");
  }

  let hits = 0;
  let misses = 0;

  const namespaced = (key: string) => `${prefix}${key}`;

  return {
    backend: "redis",
    async get(key) {
      try {
        const raw = await client.get(namespaced(key));
        if (raw === null) {
          misses += 1;
          metrics.recordCacheAccess(options.name, false);
          return undefined;
        }
        hits += 1;
        metrics.recordCacheAccess(options.name, true);
        return JSON.parse(raw) as V;
      } catch {
        return fallback.get(key);
      }
    },
    async set(key, value, ttlMs) {
      const effectiveTtl = ttlMs ?? defaultTtlMs;
      fallback.set(key, value, effectiveTtl);
      try {
        const encoded = JSON.stringify(value);
        await client.set(namespaced(key), encoded, effectiveTtl);
      } catch {
        // Fallback already populated.
      }
    },
    async delete(key) {
      const fallbackRemoved = fallback.delete(key);
      try {
        const removed = await client.del(namespaced(key));
        return removed > 0;
      } catch {
        return fallbackRemoved;
      }
    },
    async deleteByPrefix(subPrefix) {
      const fallbackRemoved = fallback.deleteByPrefix(subPrefix);
      let removed = 0;
      try {
        let cursor = "0";
        const escaped = `${prefix}${subPrefix}`.replace(/[\\*?[\]]/g, "\\$&");
        const pattern = `${escaped}*`;
        do {
          const [nextCursor, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", 100);
          cursor = nextCursor;
          if (keys.length > 0) {
            removed += await client.del(...keys);
          }
        } while (cursor !== "0");
        return removed;
      } catch {
        return fallbackRemoved;
      }
    },
    async clear() {
      fallback.clear();
      await this.deleteByPrefix("");
    },
    async close() {
      if (ownsClient) {
        await client.quit().catch(() => {});
      }
    },
    stats() {
      const fbStats = fallback.stats();
      return {
        size: fbStats.size,
        maxEntries: fbStats.maxEntries,
        hits: hits + fbStats.hits,
        misses: misses + fbStats.misses,
        evictions: fbStats.evictions,
        backend: "redis",
      };
    },
  };
}

export function createConfiguredCacheStore<V>(options: {
  name: string;
  maxEntries: number;
  defaultTtlMs?: number;
  redisUrl?: string;
}): AsyncCacheStore<V> {
  const redisUrl = (options.redisUrl ?? process.env.REDIS_URL)?.trim();
  if (redisUrl) {
    return createRedisCacheStore<V>({
      name: options.name,
      redisUrl,
      defaultTtlMs: options.defaultTtlMs,
      maxFallbackEntries: options.maxEntries,
    });
  }
  const sync = createMemoryCacheStore<V>({
    name: options.name,
    maxEntries: options.maxEntries,
    defaultTtlMs: options.defaultTtlMs,
  });
  return {
    backend: "memory",
    async get(key) {
      return sync.get(key);
    },
    async set(key, value, ttlMs) {
      sync.set(key, value, ttlMs);
    },
    async delete(key) {
      return sync.delete(key);
    },
    async deleteByPrefix(prefix) {
      return sync.deleteByPrefix(prefix);
    },
    async clear() {
      sync.clear();
    },
    async close() {},
    stats: () => sync.stats(),
  };
}
