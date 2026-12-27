import assert from "node:assert/strict";
import test from "node:test";
import { createMemoryCacheStore } from "./cacheStore.js";

test("MemoryCacheStore enforces LRU eviction, TTL expiration, prefix deletes, and stats", () => {
  let clock = 1_000;
  const cache = createMemoryCacheStore<string>({
    name: "test_lru",
    maxEntries: 2,
    defaultTtlMs: 500,
    now: () => clock,
  });

  cache.set("book:1", "one");
  cache.set("book:2", "two");
  assert.equal(cache.get("book:1"), "one"); // book:1 becomes MRU; book:2 is LRU
  cache.set("book:3", "three"); // evicts book:2

  assert.equal(cache.get("book:2"), undefined);
  assert.equal(cache.get("book:1"), "one");
  assert.equal(cache.get("book:3"), "three");

  clock += 600;
  assert.equal(cache.get("book:1"), undefined, "expired entry must miss");

  const prefixCache = createMemoryCacheStore<string>({
    name: "test_prefix",
    maxEntries: 5,
    now: () => clock,
  });
  prefixCache.set("grp:abc:1", "x");
  prefixCache.set("grp:abc:2", "y");
  prefixCache.set("grp:def:1", "z");
  assert.equal(prefixCache.deleteByPrefix("grp:abc:"), 2);
  assert.equal(prefixCache.get("grp:def:1"), "z");
  assert.equal(prefixCache.stats().size, 1);

  const stats = cache.stats();
  assert.ok(stats.hits >= 3);
  assert.ok(stats.misses >= 2);
  assert.ok(stats.evictions >= 2);
});
