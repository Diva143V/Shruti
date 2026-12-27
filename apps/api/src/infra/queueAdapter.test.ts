import assert from "node:assert/strict";
import test from "node:test";
import { createInMemoryQueueAdapter } from "./queueAdapter.js";

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await new Promise<void>((resolve) => queueMicrotask(resolve));
  }
}

test("in-memory queue drains jobs FIFO, deduplicates singletonKey, and avoids head-of-line blocking", async () => {
  const queue = createInMemoryQueueAdapter({ defaultRetryLimit: 1 });
  const processed: string[] = [];

  // Enqueue a job with no registered handler first (must NOT block queue B).
  await queue.enqueue("unhandled-queue", { id: 0 });
  await queue.enqueue("email-queue", { id: "first" }, { singletonKey: "k1" });
  const dup = await queue.enqueue("email-queue", { id: "dup" }, { singletonKey: "k1" });
  assert.equal(dup, null);
  await queue.enqueue("email-queue", { id: "second" });

  await queue.work<{ id: string }>("email-queue", async (job) => {
    processed.push(job.data.id);
  });
  await queue.start();
  await flushMicrotasks();

  assert.deepEqual(processed, ["first", "second"]);
  const stats = queue.getStats();
  assert.equal(stats.backend, "memory");
  assert.equal(stats.completed, 2);
  assert.equal(stats.pending, 1); // unhandled-queue job remains pending
  await queue.stop();
});

test("in-memory queue retries failing jobs and dead-letters after retryLimit", async () => {
  const queue = createInMemoryQueueAdapter({ defaultRetryLimit: 1 });
  let attempts = 0;

  await queue.work<{ n: number }>("flaky", async () => {
    attempts += 1;
    throw new Error("boom");
  });
  await queue.start();
  await queue.enqueue("flaky", { n: 1 });
  await flushMicrotasks();

  assert.equal(attempts, 2); // 1 initial + 1 retry
  const stats = queue.getStats();
  assert.equal(stats.failed, 2);
  assert.equal(stats.deadLettered, 1);
  await queue.stop();
});
