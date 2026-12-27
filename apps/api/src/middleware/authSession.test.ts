import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import type { AddressInfo } from "node:net";
import type { AuthUser } from "@book-tale/shared";
import type { AuthService } from "../auth.js";
import { createSessionMiddleware } from "./authSession.js";

function createFakeAuthService(options: { user?: AuthUser | null; throwOnResolve?: boolean } = {}): AuthService {
  return {
    enabled: true,
    async resolveFromRequest() {
      if (options.throwOnResolve) throw new Error("boom");
      return options.user ?? null;
    },
  } as unknown as AuthService;
}

test("authSession normalizes req.path.toLowerCase() for PUBLIC_API_PATHS when auth is enabled", async (t) => {
  const app = express();
  app.use("/api", createSessionMiddleware(createFakeAuthService({ user: null })));
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/catalog", (_req, res) => res.json({ ok: true }));
  app.post("/api/auth/login", (_req, res) => res.json({ ok: true }));
  app.get("/api/books", (_req, res) => res.json({ ok: true }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  // Mixed-case and uppercase variants of public paths must bypass auth.
  for (const path of ["/api/HEALTH", "/api/Health", "/api/Catalog", "/api/catalog"]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, `Expected 200 for public path ${path}`);
  }
  const loginRes = await fetch(`${base}/api/AUTH/Login`, { method: "POST" });
  assert.equal(loginRes.status, 200);

  // Non-public paths remain strictly 401 when unauthenticated.
  for (const path of ["/api/books", "/api/BOOKS"]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 401, `Expected 401 for protected path ${path}`);
  }
});

test("authSession assigns owner and user on valid auth and returns 503 on auth provider failure", async (t) => {
  const user: AuthUser = {
    id: "user-123",
    username: "reader",
  };
  const okApp = express();
  okApp.use("/api", createSessionMiddleware(createFakeAuthService({ user })));
  okApp.get("/api/books", (_req, res) => {
    res.json({ owner: res.locals.owner, username: (res.locals.user as AuthUser).username });
  });

  const okServer = okApp.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => okServer.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => okServer.close(() => resolve())));
  const okBase = `http://127.0.0.1:${(okServer.address() as AddressInfo).port}`;

  const okRes = await fetch(`${okBase}/api/books`);
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { owner: "user-123", username: "reader" });

  const failApp = express();
  failApp.use("/api", createSessionMiddleware(createFakeAuthService({ throwOnResolve: true })));
  failApp.get("/api/books", (_req, res) => res.json({ ok: true }));

  const failServer = failApp.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => failServer.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => failServer.close(() => resolve())));
  const failBase = `http://127.0.0.1:${(failServer.address() as AddressInfo).port}`;

  const failRes = await fetch(`${failBase}/api/books`);
  assert.equal(failRes.status, 503);
});

test("authSession issues a 64-hex legacy owner cookie when auth is disabled", async (t) => {
  const app = express();
  app.use("/api", createSessionMiddleware());
  app.get("/api/books", (_req, res) => res.json({ owner: res.locals.owner }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const res = await fetch(`${base}/api/books`);
  assert.equal(res.status, 200);
  const body = (await res.json()) as { owner: string };
  assert.match(body.owner, /^[a-f0-9]{64}$/);
  assert.match(res.headers.get("set-cookie") ?? "", /book_tale_owner=[a-f0-9]{64}/);
  assert.equal(res.headers.get("cache-control"), "no-store");
});
