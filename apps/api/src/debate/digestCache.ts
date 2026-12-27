import type { DigestResponse } from "@book-tale/shared";

const MAX_DIGEST_CACHE_ENTRIES = 200;
const MAX_DIGEST_EPOCH_ENTRIES = 500;

interface DigestCacheEntry {
  bookId: string;
  groupKey: string;
  response: DigestResponse;
}

const digestCache = new Map<string, DigestCacheEntry>();
const digestEpochs = new Map<string, number>();

export function epochKeyFor(bookId: string, groupKey: string): string {
  return JSON.stringify([bookId, groupKey]);
}

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

export function getDigestEpoch(epochKey: string): number {
  return digestEpochs.get(epochKey) ?? 0;
}

export function getCachedDigest(cacheKey: string): DigestResponse | undefined {
  const cached = digestCache.get(cacheKey);
  if (!cached) return undefined;
  setBounded(digestCache, cacheKey, cached, MAX_DIGEST_CACHE_ENTRIES);
  return cached.response;
}

export function setCachedDigest(
  cacheKey: string,
  bookId: string,
  groupKey: string,
  response: DigestResponse
): void {
  setBounded(digestCache, cacheKey, { bookId, groupKey, response }, MAX_DIGEST_CACHE_ENTRIES);
}

export function invalidateGroupDigestCache(groupKey: string, bookId: string): void {
  const epochKey = epochKeyFor(bookId, groupKey);
  setBounded(digestEpochs, epochKey, (digestEpochs.get(epochKey) ?? 0) + 1, MAX_DIGEST_EPOCH_ENTRIES);
  for (const [key, entry] of digestCache.entries()) {
    if (entry.bookId === bookId && entry.groupKey === groupKey) {
      digestCache.delete(key);
    }
  }
}
