import type express from "express";
import { rateLimit as expressRateLimit, ipKeyGenerator, MemoryStore } from "express-rate-limit";

const MAX_RATE_BUCKETS = 5_000;
const WINDOW_MS = 60_000;

export interface RateLimiter {
  consume(key: string, maxPerMinute: number, now?: number): boolean;
  rateLimit(maxPerMinute: number, bucketName: string): express.RequestHandler;
  rateLimitByIp(maxPerMinute: number, bucketName: string): express.RequestHandler;
  clear(): void;
}

export function createRateLimiter(options: { authEnabled: boolean }): RateLimiter {
  const buckets = new Map<string, number[]>();
  const middlewares: express.RequestHandler[] = [];
  const resetFns: Array<() => void> = [];
  let lastSweep = 0;

  function prune(now: number): void {
    if (now - lastSweep < WINDOW_MS && buckets.size < MAX_RATE_BUCKETS) return;
    lastSweep = now;
    for (const [key, timestamps] of buckets) {
      const alive = timestamps.filter((ts) => now - ts < WINDOW_MS);
      if (alive.length === 0) buckets.delete(key);
      else if (alive.length !== timestamps.length) buckets.set(key, alive);
    }
    while (buckets.size >= MAX_RATE_BUCKETS) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  function consume(key: string, maxPerMinute: number, now = Date.now()): boolean {
    prune(now);
    const recent = (buckets.get(key) ?? []).filter((ts) => now - ts < WINDOW_MS);
    if (recent.length >= maxPerMinute) return false;
    recent.push(now);
    buckets.delete(key);
    buckets.set(key, recent);
    return true;
  }

  function buildMiddleware(
    maxPerMinute: number,
    bucketName: string,
    mode: "ownerOrIp" | "ipPreferred"
  ): express.RequestHandler {
    const keyGenerator = (req: express.Request, res: express.Response): string => {
      const ipKey = ipKeyGenerator(req.ip || "127.0.0.1");
      if (mode === "ipPreferred") {
        return `${bucketName}:ip:${ipKey}`;
      }
      if (options.authEnabled && res.locals.owner) {
        return `${bucketName}:owner:${String(res.locals.owner)}`;
      }
      return `${bucketName}:ip:${ipKey}`;
    };

    const store = new MemoryStore();
    const handler = expressRateLimit({
      windowMs: WINDOW_MS,
      limit: maxPerMinute,
      store,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      validate: {
        ip: false,
        trustProxy: false,
        xForwardedForHeader: false,
        keyGeneratorIpFallback: false,
      },
      keyGenerator,
      message: { error: "Too many requests. Please wait a moment and try again." },
    });

    middlewares.push(handler);
    resetFns.push(() => {
      store.resetAll();
    });
    return handler;
  }

  return {
    consume,
    rateLimit: (maxPerMinute, bucketName) => buildMiddleware(maxPerMinute, bucketName, "ownerOrIp"),
    rateLimitByIp: (maxPerMinute, bucketName) =>
      buildMiddleware(maxPerMinute, bucketName, "ipPreferred"),
    clear: () => {
      buckets.clear();
      for (const reset of resetFns) reset();
    },
  };
}
