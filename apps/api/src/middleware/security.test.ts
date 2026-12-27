import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import { createSecurityMiddleware } from "./security.js";

test("security middleware blocks disallowed cross-origin unsafe API requests and allows allowlisted origins", async (t) => {
  const app = express();
  app.set("trust proxy", 1);
  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo" });
  app.use(createSecurityMiddleware(config, new Set(["https://Trusted.Example"])));
  app.post("/api/test", (_req, res) => res.json({ ok: true }));
  app.get("/api/test", (_req, res) => res.json({ ok: true }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const evilRes = await fetch(`${base}/api/test`, {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(evilRes.status, 403);

  const evilPreflight = await fetch(`${base}/api/test`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(evilPreflight.status, 403);

  // Express routes are case-insensitive; mixed-case /API/ must not bypass CSRF or CORS checks.
  const upperEvilRes = await fetch(`${base}/API/test`, {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(upperEvilRes.status, 403);

  const upperEvilPreflight = await fetch(`${base}/Api/test`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(upperEvilPreflight.status, 403);

  // Protocol-downgrade CSRF: request arrived via HTTPS proxy but Origin uses HTTP for same host.
  const downgradeRes = await fetch(`${base}/api/test`, {
    method: "POST",
    headers: {
      Origin: `http://127.0.0.1:${port}`,
      "X-Forwarded-Proto": "https",
    },
  });
  assert.equal(downgradeRes.status, 403);

  const trustedRes = await fetch(`${base}/api/test`, {
    method: "POST",
    headers: { Origin: "https://trusted.example" },
  });
  assert.equal(trustedRes.status, 200);
  assert.equal(trustedRes.headers.get("access-control-allow-origin"), "https://trusted.example");
  assert.match(trustedRes.headers.get("access-control-expose-headers") || "", /X-Request-Id/i);

  const preflight = await fetch(`${base}/api/test`, {
    method: "OPTIONS",
    headers: { Origin: "https://trusted.example" },
  });
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /X-Request-Id/i);

  const getRes = await fetch(`${base}/api/test`);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(getRes.headers.get("content-security-policy") || "", /default-src 'self'/);
});

test("createApp applies security headers and x-request-id on malformed JSON and bounds unmatched metrics", async (t) => {
  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow);

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const badJson = await fetch(`${base}/api/debate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{not-json",
  });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.headers.get("x-content-type-options"), "nosniff");
  assert.match(badJson.headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.ok(badJson.headers.get("x-request-id"));

  const missing = await fetch(`${base}/api/nonexistent-scan-path?token=super-secret-value`);
  assert.equal(missing.status, 404);

  const metricsRes = await fetch(`${base}/api/metrics`);
  assert.equal(metricsRes.status, 200);
  const metricsText = await metricsRes.text();
  assert.equal(metricsText.includes("super-secret-value"), false);
  assert.equal(metricsText.includes("nonexistent-scan-path"), false);
  assert.match(metricsText, /route="\/api\/<unmatched>"/);
});
