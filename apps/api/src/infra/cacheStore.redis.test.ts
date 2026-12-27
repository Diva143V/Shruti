import assert from "node:assert/strict";
import test from "node:test";
import {
  createConfiguredCacheStore,
  createRedisCacheStore,
  type RedisClientLike,
} from "./cacheStore.js";

function createFakeRedis(
  options: { failOps?: boolean } = {}
): RedisClientLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  const check = () => {
    if (options.failOps) throw new Error("Redis unavailable");
  };
  return {
    map,
    async get(key) {
      check();
      return map.get(key) ?? null;
    },
    async set(key, value) {
      check();
      map.set(key, value);
      return "OK";
    },
    async del(...keys) {
      check();
      let removed = 0;
      for (const k of keys) {
        if (map.delete(k)) removed += 1;
      }
      return removed;
    },
    async scan(_cursor, _matchToken, pattern) {
      check();
      const prefix = pattern.replace(/\*$/, "");
      const matched = [...map.keys()].filter((k) => k.startsWith(prefix));
      return ["0", matched];
    },
    async quit() {
      return "OK";
    },
  };
}

test("createRedisCacheStore stores, retrieves, deletes by prefix, and falls back gracefully on Redis errors", async () => {
  const fake = createFakeRedis();
  const cache = createRedisCacheStore<{ value: number }>({
    name: "tts_test",
    client: fake,
    keyPrefix: "shruti:test:",
    defaultTtlMs: 60_000,
  });

  assert.equal(cache.backend, "redis");
  assert.equal(await cache.get("missing"), undefined);

  await cache.set("voice:a", { value: 1 });
  await cache.set("voice:b", { value: 2 });
  await cache.set("other:c", { value: 3 });

  assert.deepEqual(await cache.get("voice:a"), { value: 1 });
  assert.equal(fake.map.has("shruti:test:voice:a"), true);

  const removed = await cache.deleteByPrefix("voice:");
  assert.equal(removed, 2);
  assert.equal(await cache.get("voice:a"), undefined);
  assert.deepEqual(await cache.get("other:c"), { value: 3 });

  // Fault injection: fallback LRU keeps working when Redis throws.
  const failing = createRedisCacheStore<{ ok: boolean }>({
    name: "tts_fail",
    client: createFakeRedis({ failOps: true }),
    keyPrefix: "shruti:fail:",
  });
  await failing.set("k1", { ok: true });
  assert.deepEqual(await failing.get("k1"), { ok: true });
  assert.equal(await failing.delete("k1"), true);

  // deleteByPrefix escapes Redis glob metacharacters before SCAN MATCH.
  let seenPattern = "";
  const patternCache = createRedisCacheStore<string>({
    name: "glob_test",
    keyPrefix: "shruti:glob:",
    client: {
      async get() {
        return null;
      },
      async set() {
        return "OK";
      },
      async del() {
        return 0;
      },
      async scan(_cursor, _m, pattern) {
        seenPattern = pattern;
        return ["0", []];
      },
      async quit() {
        return "OK";
      },
    },
  });
  await patternCache.deleteByPrefix("a*b?[c]");
  assert.equal(seenPattern, "shruti:glob:a\\*b\\?\\[c\\]*");
});

test("createConfiguredCacheStore defaults to bounded memory LRU when REDIS_URL is unset", async () => {
  const prev = process.env.REDIS_URL;
  delete process.env.REDIS_URL;
  try {
    const store = createConfiguredCacheStore<string>({
      name: "default_cfg",
      maxEntries: 2,
    });
    assert.equal(store.backend, "memory");
    await store.set("a", "1");
    await store.set("b", "2");
    await store.set("c", "3");
    assert.equal(await store.get("a"), undefined);
    assert.equal(await store.get("c"), "3");
    await store.close();
  } finally {
    if (prev !== undefined) process.env.REDIS_URL = prev;
  }
});
