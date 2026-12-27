import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import express from "express";
import pino from "pino";
import { createHttpLoggerMiddleware, createLogger, redactValue } from "./logger.js";

test("logger emits structured JSON in json mode and redacts sensitive fields recursively", () => {
  const lines: string[] = [];
  const log = createLogger({
    level: "debug",
    json: true,
    base: { service: "shruti-api" },
    sink: (line) => lines.push(line),
  });

  log.info("auth.event", {
    requestId: "req-1234",
    authorization: "Bearer super-secret",
    cookie: "shruti_at=abc",
    nested: {
      sarvamApiKey: "sk_live_123",
      inviteCode: "CLUB-9999",
      safeField: "visible",
    },
  });

  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]) as Record<string, unknown>;
  assert.equal(parsed.service, "shruti-api");
  assert.equal(parsed.requestId, "req-1234");
  assert.equal(parsed.authorization, "[redacted]");
  assert.equal(parsed.cookie, "[redacted]");
  assert.deepEqual(parsed.nested, {
    sarvamApiKey: "[redacted]",
    inviteCode: "[redacted]",
    safeField: "visible",
  });
});

test("redactValue scrubs bearer/key patterns without corrupting English words and handles circular objects", () => {
  const cleaned = redactValue(
    new Error("Task failed: request skipped on disk with sk_test_abcdef12345")
  );
  assert.deepEqual(cleaned, {
    name: "Error",
    message: "Task failed: request skipped on disk with [redacted]",
  });

  assert.equal(redactValue("Header Bearer abc.def.ghi failed"), "Header [redacted] failed");
  const circular: Record<string, unknown> = { ok: true, envelope: "v1:a:b:c" };
  circular.self = circular;
  assert.deepEqual(redactValue(circular), {
    ok: true,
    envelope: "[redacted]",
    self: "[circular]",
  });

  const lines: string[] = [];
  const log = createLogger({ level: "warn", json: false, sink: (l) => lines.push(l) });
  log.debug("ignored");
  log.info("ignored");
  log.warn("visible");
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\[WARN\] visible/);
});

test("createHttpLoggerMiddleware scrubs inline secrets from error messages", async (t) => {
  const lines: string[] = [];
  const sinkLogger = pino(
    { level: "info" },
    {
      write(chunk: string) {
        lines.push(chunk);
      },
    }
  );
  const app = express();
  app.use(createHttpLoggerMiddleware({ logger: sinkLogger, enabled: true }));
  app.get("/api/boom", (_req, _res, next) => {
    next(new Error("Upstream rejected sk_live_secretvalue123456"));
  });
  app.use(
    (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.err = err;
      res.status(500).json({ error: "fail" });
    }
  );

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;

  const res = await fetch(`http://127.0.0.1:${port}/api/boom`);
  assert.equal(res.status, 500);
  const combined = lines.join("\n");
  assert.equal(combined.includes("sk_live_secretvalue123456"), false);
  assert.match(combined, /\[redacted\]/);
});
