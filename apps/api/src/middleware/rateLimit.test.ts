import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import { createRateLimiter } from "./rateLimit.js";

test("rateLimitByIp keys by IP even when authenticated and clear() resets counters", async (t) => {
  const limiter = createRateLimiter({ authEnabled: true });
  const app = express();
  app.use((req, res, next) => {
    const owner = req.headers["x-test-owner"];
    if (typeof owner === "string") res.locals.owner = owner;
    next();
  });
  app.get("/limited-ip", limiter.rateLimitByIp(2, "ip-bucket"), (_req, res) => {
    res.json({ ok: true });
  });

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  // Rotating x-test-owner must NOT bypass rateLimitByIp.
  assert.equal(
    (await fetch(`${base}/limited-ip`, { headers: { "x-test-owner": "u1" } })).status,
    200
  );
  assert.equal(
    (await fetch(`${base}/limited-ip`, { headers: { "x-test-owner": "u2" } })).status,
    200
  );
  assert.equal(
    (await fetch(`${base}/limited-ip`, { headers: { "x-test-owner": "u3" } })).status,
    429
  );

  limiter.clear();
  assert.equal(
    (await fetch(`${base}/limited-ip`, { headers: { "x-test-owner": "u4" } })).status,
    200
  );
});
