import { randomUUID } from "node:crypto";
import { PgBoss } from "pg-boss";
import { logger } from "../observability/logger.js";

export interface QueueJob<T = unknown> {
  id: string;
  name: string;
  data: T;
  attempts: number;
  createdAt: string;
}

export interface QueueStats {
  backend: "memory" | "pg-boss";
  started: boolean;
  enqueued: number;
  completed: number;
  failed: number;
  pending: number;
  deadLettered: number;
}

export interface EnqueueOptions {
  singletonKey?: string;
  retryLimit?: number;
  startAfterSeconds?: number;
}

export type QueueHandler<T = unknown> = (job: QueueJob<T>) => Promise<void>;

export interface QueueAdapter {
  readonly backend: "memory" | "pg-boss";
  start(): Promise<void>;
  stop(): Promise<void>;
  enqueue<T extends object>(
    name: string,
    data: T,
    options?: EnqueueOptions
  ): Promise<string | null>;
  work<T extends object>(name: string, handler: QueueHandler<T>): Promise<void>;
  getStats(): QueueStats;
}

export function createInMemoryQueueAdapter(
  options: { defaultRetryLimit?: number } = {}
): QueueAdapter {
  const defaultRetryLimit = Math.max(0, options.defaultRetryLimit ?? 2);
  const handlers = new Map<string, QueueHandler<unknown>>();
  const queue: Array<{ job: QueueJob<unknown>; retryLimit: number }> = [];
  const deadLetters: QueueJob<unknown>[] = [];
  const seenSingletonKeys = new Set<string>();

  let started = false;
  let draining = false;
  let enqueued = 0;
  let completed = 0;
  let failed = 0;

  async function drain(): Promise<void> {
    if (!started || draining) return;
    draining = true;
    try {
      while (started && queue.length > 0) {
        const readyIndex = queue.findIndex((item) => handlers.has(item.job.name));
        if (readyIndex === -1) break;
        const [next] = queue.splice(readyIndex, 1);
        const handler = handlers.get(next.job.name)!;
        next.job.attempts += 1;
        try {
          await handler(next.job);
          completed += 1;
        } catch (err) {
          failed += 1;
          if (next.job.attempts <= next.retryLimit) {
            queue.push(next);
          } else {
            deadLetters.push(next.job);
            logger.warn("queue.memory.dead_letter", {
              queue: next.job.name,
              jobId: next.job.id,
              attempts: next.job.attempts,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }
      }
    } finally {
      draining = false;
    }
  }

  return {
    backend: "memory",
    async start() {
      started = true;
      await drain();
    },
    async stop() {
      started = false;
    },
    async enqueue<T extends object>(name: string, data: T, enqueueOpts?: EnqueueOptions) {
      if (enqueueOpts?.singletonKey) {
        const key = `${name}:${enqueueOpts.singletonKey}`;
        if (seenSingletonKeys.has(key)) return null;
        seenSingletonKeys.add(key);
      }
      const job: QueueJob<unknown> = {
        id: randomUUID(),
        name,
        data,
        attempts: 0,
        createdAt: new Date().toISOString(),
      };
      enqueued += 1;
      queue.push({ job, retryLimit: enqueueOpts?.retryLimit ?? defaultRetryLimit });
      if (started) {
        queueMicrotask(() => {
          void drain();
        });
      }
      return job.id;
    },
    async work<T extends object>(name: string, handler: QueueHandler<T>) {
      handlers.set(name, handler as QueueHandler<unknown>);
      if (started) {
        queueMicrotask(() => {
          void drain();
        });
      }
    },
    getStats() {
      return {
        backend: "memory",
        started,
        enqueued,
        completed,
        failed,
        pending: queue.length,
        deadLettered: deadLetters.length,
      };
    },
  };
}

export function createPgBossQueueAdapter(options: {
  connectionString: string;
  schema?: string;
}): QueueAdapter {
  const boss = new PgBoss({
    connectionString: options.connectionString,
    schema: options.schema ?? "pgboss",
  });

  boss.on("error", (err) => {
    logger.warn("queue.pgboss.error", {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  let started = false;
  let enqueued = 0;
  let completed = 0;
  let failed = 0;

  return {
    backend: "pg-boss",
    async start() {
      await boss.start();
      started = true;
    },
    async stop() {
      if (!started) return;
      await boss.stop({ graceful: true, timeout: 5_000 });
      started = false;
    },
    async enqueue<T extends object>(name: string, data: T, enqueueOpts?: EnqueueOptions) {
      await boss.createQueue(name);
      const id = await boss.send(name, data, {
        singletonKey: enqueueOpts?.singletonKey,
        retryLimit: enqueueOpts?.retryLimit ?? 3,
        startAfter: enqueueOpts?.startAfterSeconds,
      });
      if (id) enqueued += 1;
      return id;
    },
    async work<T extends object>(name: string, handler: QueueHandler<T>) {
      await boss.createQueue(name);
      await boss.work<T>(name, async (jobs) => {
        for (const job of jobs) {
          try {
            await handler({
              id: job.id,
              name: job.name,
              data: job.data,
              attempts: 1,
              createdAt: new Date().toISOString(),
            });
            completed += 1;
          } catch (err) {
            failed += 1;
            throw err;
          }
        }
      });
    },
    getStats() {
      return {
        backend: "pg-boss",
        started,
        enqueued,
        completed,
        failed,
        pending: Math.max(0, enqueued - completed - failed),
        deadLettered: 0,
      };
    },
  };
}

export function createConfiguredQueueAdapter(databaseUrl?: string): QueueAdapter {
  const url = databaseUrl?.trim();
  if (url) {
    return createPgBossQueueAdapter({ connectionString: url });
  }
  return createInMemoryQueueAdapter();
}
