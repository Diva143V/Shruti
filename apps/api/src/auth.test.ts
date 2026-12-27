import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import type pg from "pg";
import {
  ACCESS_COOKIE,
  AuthError,
  REFRESH_COOKIE,
  createAuthService,
  createSupabaseAuthProvider,
  registerSchema,
  usernameToSyntheticEmail,
  type AuthProvider,
} from "./auth.js";
import { createApp } from "./app.js";
import { books } from "./books.js";
import { loadConfig } from "./config.js";
import { createPostgresJournalStore } from "./journalStore.js";
import { createInMemoryAdapter } from "./memory.js";
import { createEphemeralMemoryStore } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createMemoryProfileStore, createPostgresProfileStore } from "./profileStore.js";
import { createPostgresProgressStore } from "./progressStore.js";
import { createPostgresUploadStore } from "./uploadStore.js";
import { setUploadStore } from "./uploads.js";

function createFakeAuthProvider(): AuthProvider {
  const usersByEmail = new Map<string, { id: string; password: string }>();
  const accessTokens = new Map<string, string>();
  const refreshTokens = new Map<string, string>();

  const issue = (userId: string) => {
    const accessToken = `at-${randomUUID()}`;
    const refreshToken = `rt-${randomUUID()}`;
    accessTokens.set(accessToken, userId);
    refreshTokens.set(refreshToken, userId);
    return { userId, tokens: { accessToken, refreshToken, expiresIn: 3600 } };
  };

  return {
    async register(username, password) {
      const email = usernameToSyntheticEmail(username);
      if (usersByEmail.has(email)) throw new AuthError("That username is already taken.", 409);
      const id = randomUUID();
      usersByEmail.set(email, { id, password });
      return issue(id);
    },
    async login(username, password) {
      const email = usernameToSyntheticEmail(username);
      const rec = usersByEmail.get(email);
      if (!rec || rec.password !== password) {
        throw new AuthError("Invalid username or password.", 401);
      }
      return issue(rec.id);
    },
    async getUser(accessToken) {
      const id = accessTokens.get(accessToken);
      return id ? { userId: id } : null;
    },
    async refresh(refreshToken) {
      const id = refreshTokens.get(refreshToken);
      if (!id) return null;
      refreshTokens.delete(refreshToken);
      return issue(id);
    },
    async logout(accessToken) {
      accessTokens.delete(accessToken);
    },
    async deleteUser(userId) {
      for (const [email, rec] of usersByEmail) {
        if (rec.id === userId) usersByEmail.delete(email);
      }
    },
    async updateUsername(userId, username) {
      const nextEmail = usernameToSyntheticEmail(username);
      for (const [email, rec] of usersByEmail) {
        if (rec.id === userId) {
          usersByEmail.delete(email);
          usersByEmail.set(nextEmail, rec);
          return;
        }
      }
      throw new AuthError("Profile not found.", 400);
    },
    async updatePassword(userId, newPassword) {
      for (const rec of usersByEmail.values()) {
        if (rec.id === userId) {
          rec.password = newPassword;
          return;
        }
      }
      throw new AuthError("Profile not found.", 400);
    },
    expireAccessForTest(token: string) {
      accessTokens.delete(token);
    },
  } as AuthProvider & { expireAccessForTest(token: string): void };
}

function mergeCookies(existing: string, setCookieHeaders: string[]): string {
  const jar = new Map<string, string>();
  for (const part of existing.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq > 0) jar.set(trimmed.slice(0, eq), trimmed.slice(eq + 1));
  }
  for (const raw of setCookieHeaders) {
    const first = raw.split(";")[0] ?? "";
    const eq = first.indexOf("=");
    if (eq <= 0) continue;
    const k = first.slice(0, eq).trim();
    const v = first.slice(eq + 1).trim();
    if (!v || /Max-Age=0/i.test(raw)) jar.delete(k);
    else jar.set(k, v);
  }
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function setupServer(t: test.TestContext, sessionCacheTtlMs = 30_000) {
  const provider = createFakeAuthProvider() as AuthProvider & { expireAccessForTest(token: string): void };
  const profiles = createMemoryProfileStore();
  const authService = createAuthService(provider, profiles, {
    enabled: true,
    isProduction: false,
    sessionCacheTtlMs,
  });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const config = loadConfig({
    SARVAM_MODE: "demo",
    HINDSIGHT_MODE: "demo",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  });
  const server = createApp(config, workflow, {
    authService,
    voiceReady: true,
    dbReady: false,
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { baseUrl, provider, profiles, authService };
}

test("registerSchema validates usernames, normalizes case, and rejects reserved names", () => {
  assert.equal(registerSchema.parse({ username: "  Alice_99 ", password: "password123" }).username, "alice_99");
  assert.equal(registerSchema.safeParse({ username: "ab", password: "password123" }).success, false);
  assert.equal(registerSchema.safeParse({ username: "bad user", password: "password123" }).success, false);
  assert.equal(registerSchema.safeParse({ username: "admin", password: "password123" }).success, false);
  assert.equal(registerSchema.safeParse({ username: "alice", password: "short" }).success, false);
});

test("register -> me -> logout -> login works with HttpOnly cookies and never exposes synthetic emails", async (t) => {
  const { baseUrl } = await setupServer(t);

  // Unauthenticated endpoints return 401; /api/health, /api/catalog & /api/auth/me stay public.
  assert.equal((await fetch(`${baseUrl}/api/books`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/journal`)).status, 401);
  const catalogRes = await fetch(`${baseUrl}/api/catalog`);
  assert.equal(catalogRes.status, 200);
  const catalogList = (await catalogRes.json()) as Array<{ source: string }>;
  assert.equal(catalogList.length, books.length);
  assert.ok(catalogList.every((b) => b.source === "sample"));
  assert.equal((await fetch(`${baseUrl}/api/books/upload`, { method: "POST" })).status, 401);
  assert.equal(
    (
      await fetch(`${baseUrl}/api/debate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: "on-liberty", messages: [{ role: "user", content: "Hi" }] }),
      })
    ).status,
    401
  );
  const health = await (await fetch(`${baseUrl}/api/health`)).json();
  assert.equal(health.authEnabled, true);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/auth/me`)).json(), {
    authenticated: false,
    user: null,
    authEnabled: true,
  });

  // Register Alice
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "AliceReader", password: "strongPassword1!" }),
  });
  assert.equal(regRes.status, 201);
  const setCookies = regRes.headers.getSetCookie();
  assert.ok(setCookies.some((c) => c.startsWith(`${ACCESS_COOKIE}=`) && /HttpOnly/i.test(c)));
  assert.ok(setCookies.some((c) => c.startsWith(`${REFRESH_COOKIE}=`) && /HttpOnly/i.test(c)));
  const regBody = await regRes.text();
  assert.ok(!regBody.includes("@"), "synthetic email must never leak in API response");
  const regJson = JSON.parse(regBody);
  assert.equal(regJson.user.username, "alicereader");

  const cookie = mergeCookies("", setCookies);

  // Duplicate username rejected with 409
  const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "alicereader", password: "anotherPassword1!" }),
  });
  assert.equal(dupRes.status, 409);

  // Authenticated /api/auth/me & /api/books work
  const meJson = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } })).json();
  assert.equal(meJson.authenticated, true);
  assert.equal(meJson.user.username, "alicereader");

  // Logout clears session cookies and blocks subsequent requests
  const outRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(outRes.status, 200);
  const clearedCookie = mergeCookies(cookie, outRes.headers.getSetCookie());
  assert.equal((await fetch(`${baseUrl}/api/books`, { headers: { Cookie: clearedCookie } })).status, 401);

  // Wrong password returns generic 401
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "alicereader", password: "wrongPassword!" }),
  });
  assert.equal(badLogin.status, 401);
  assert.equal((await badLogin.json()).error, "Invalid username or password.");

  // Valid login succeeds
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "ALICEREADER", password: "strongPassword1!" }),
  });
  assert.equal(loginRes.status, 200);
  assert.equal((await loginRes.json()).user.username, "alicereader");
});

test("logout after transparent refresh revokes the rotated access token", async (t) => {
  const { baseUrl, provider } = await setupServer(t, 0);
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "logoutrefresh", password: "strongPassword1!" }),
  });
  const cookie = mergeCookies("", regRes.headers.getSetCookie());
  const oldAccess = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${ACCESS_COOKIE}=`))!.split("=")[1];
  provider.expireAccessForTest(oldAccess);

  const revoked: string[] = [];
  const originalLogout = provider.logout.bind(provider);
  provider.logout = async (accessToken) => {
    revoked.push(accessToken);
    await originalLogout(accessToken);
  };

  const outRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: cookie },
  });
  assert.equal(outRes.status, 200);
  assert.equal(revoked.length, 1);
  assert.notEqual(revoked[0], oldAccess);
  assert.equal(await provider.getUser(revoked[0]!), null);
});

test("expired access token transparently refreshes via shruti_rt cookie", async (t) => {
  const { baseUrl, provider } = await setupServer(t, 0);
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "refresher", password: "strongPassword1!" }),
  });
  const cookie = mergeCookies("", regRes.headers.getSetCookie());
  const oldAccess = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${ACCESS_COOKIE}=`))!.split("=")[1];
  provider.expireAccessForTest(oldAccess);

  const booksRes = await fetch(`${baseUrl}/api/books`, { headers: { Cookie: cookie } });
  assert.equal(booksRes.status, 200);
  assert.ok(booksRes.headers.getSetCookie().some((c) => c.startsWith(`${ACCESS_COOKIE}=`)));
});

test("concurrent expired-token requests share a single refresh call and /api/auth/me surfaces outages as 503", async (t) => {
  const { baseUrl, provider } = await setupServer(t, 0);
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "concurrent", password: "strongPassword1!" }),
  });
  const cookie = mergeCookies("", regRes.headers.getSetCookie());
  const oldAccess = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${ACCESS_COOKIE}=`))!.split("=")[1];
  provider.expireAccessForTest(oldAccess);

  const origRefresh = provider.refresh.bind(provider);
  let refreshCalls = 0;
  provider.refresh = async (rt) => {
    refreshCalls += 1;
    await new Promise((r) => setTimeout(r, 40));
    return origRefresh(rt);
  };
  const [r1, r2] = await Promise.all([
    fetch(`${baseUrl}/api/books`, { headers: { Cookie: cookie } }),
    fetch(`${baseUrl}/api/books`, { headers: { Cookie: cookie } }),
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.equal(refreshCalls, 1);

  provider.getUser = async () => { throw new Error("upstream down"); };
  const outageRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal(outageRes.status, 503);
});

test("two users have strict isolation across uploads, journal, progress, and opt-in claim works on register", async (t) => {
  const db = new PGlite();
  t.after(async () => { await db.close(); });
  // Create minimal auth.users table inside PGlite to match the FK in book_tale_profiles.
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text UNIQUE);
  `);
  const poolLike = {
    query: (sql: string, params?: unknown[]) => db.query(sql, params),
  } as unknown as pg.Pool;

  const uploadStore = await createPostgresUploadStore(poolLike);
  const journalStore = await createPostgresJournalStore(poolLike);
  const progressStore = await createPostgresProgressStore(poolLike);
  const profileStore = await createPostgresProfileStore(poolLike);
  setUploadStore(uploadStore);

  const anonOwner = "a".repeat(64);
  const anonUploadId = randomUUID();
  await uploadStore.save(
    anonOwner,
    {
      book: {
        id: anonUploadId,
        title: "Anon Legacy Book",
        author: "Reader",
        genre: "Uploaded PDF",
        thesis: "A legacy thesis.",
        reference: "From this browser.",
        source: "upload",
        pageCount: 1,
        createdAt: new Date().toISOString(),
      },
      pages: [{ page: 1, text: "Hello anonymous world." }],
    },
    null,
    Buffer.from("%PDF-1.4\n%%EOF")
  );
  await journalStore.upsert(anonOwner, {
    id: "j-anon-1",
    bookId: "on-liberty",
    bookTitle: "On Liberty",
    bookAuthor: "Mill",
    bookGenre: "Philosophy",
    thesis: "Harm principle",
    savedAt: new Date().toISOString(),
    mode: "demo",
    turnCount: 1,
    messages: [{ role: "user", content: "Legacy note" }],
  });
  await progressStore.save(anonOwner, anonUploadId, { currentPage: 1, totalPages: 1, completed: true });

  const aliceProvider = createFakeAuthProvider();
  const origRegister = aliceProvider.register.bind(aliceProvider);
  aliceProvider.register = async (u, p) => {
    const res = await origRegister(u, p);
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      res.userId,
      usernameToSyntheticEmail(u),
    ]);
    return res;
  };
  const authService = createAuthService(aliceProvider, profileStore, { enabled: true, isProduction: false });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const config = loadConfig({
    SARVAM_MODE: "demo",
    HINDSIGHT_MODE: "demo",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  });
  const server = createApp(config, workflow, {
    authService,
    journalStore,
    progressStore,
    dbReady: true,
    voiceReady: true,
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Alice registers WITH claimExistingData=true and her old anonymous cookie
  const aliceReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: `book_tale_owner=${anonOwner}` },
    body: JSON.stringify({ username: "alice", password: "alicePassword1!", claimExistingData: true }),
  });
  assert.equal(aliceReg.status, 201);
  const aliceRegJson = await aliceReg.json();
  assert.deepEqual(aliceRegJson.claimed, { uploadsMoved: 1, journalMoved: 1, progressMoved: 1 });
  const aliceCookie = mergeCookies("", aliceReg.headers.getSetCookie());

  // Alice sees all curated books + her claimed upload + journal + progress
  const aliceBooks = await (await fetch(`${baseUrl}/api/books`, { headers: { Cookie: aliceCookie } })).json();
  assert.equal(aliceBooks.length, books.length + 1);
  assert.ok(aliceBooks.some((b: { id: string }) => b.id === anonUploadId));
  const aliceJournal = await (await fetch(`${baseUrl}/api/journal`, { headers: { Cookie: aliceCookie } })).json();
  assert.equal(aliceJournal.entries.length, 1);
  const aliceProg = await (await fetch(`${baseUrl}/api/books/${anonUploadId}/progress`, { headers: { Cookie: aliceCookie } })).json();
  assert.equal(aliceProg.progress.completed, true);

  const sectionPath = `${baseUrl}/api/books/${anonUploadId}/upload-section`;
  function moveUpload(cookie: string, section: string | null) {
    return fetch(sectionPath, {
      method: "PATCH",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ section }),
    });
  }
  assert.equal((await moveUpload(aliceCookie, "   ")).status, 400);
  assert.equal((await moveUpload(aliceCookie, "a".repeat(49))).status, 400);
  const [moved, restructured] = await Promise.all([
    moveUpload(aliceCookie, "  Course   notes  "),
    fetch(`${baseUrl}/api/books/${anonUploadId}/structure`, {
      method: "PATCH",
      headers: { Cookie: aliceCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ storyStartPage: 1 }),
    }),
  ]);
  assert.equal(moved.status, 200);
  assert.equal(restructured.status, 200);
  const savedUpload = await uploadStore.get(aliceRegJson.user.id, anonUploadId);
  assert.equal(savedUpload?.book.uploadSection, "Course notes");
  assert.equal(savedUpload?.book.structure?.source, "user");
  assert.equal(savedUpload?.pages[0]?.text, "Hello anonymous world.");

  // Bob registers on the same server — must NOT see ANY of Alice's data!
  const bobReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "bob", password: "bobPassword1!" }),
  });
  assert.equal(bobReg.status, 201);
  const bobCookie = mergeCookies("", bobReg.headers.getSetCookie());

  assert.equal((await moveUpload(bobCookie, "Bob's notes")).status, 404);
  assert.equal((await uploadStore.get(aliceRegJson.user.id, anonUploadId))?.book.uploadSection, "Course notes");
  assert.equal((await (await moveUpload(aliceCookie, null)).json()).uploadSection, null);

  const bobBooks = await (await fetch(`${baseUrl}/api/books`, { headers: { Cookie: bobCookie } })).json();
  assert.equal(bobBooks.length, books.length);
  assert.ok(!bobBooks.some((b: { id: string }) => b.id === anonUploadId));
  assert.equal((await fetch(`${baseUrl}/api/books/${anonUploadId}/pages`, { headers: { Cookie: bobCookie } })).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/books/${anonUploadId}/pdf`, { headers: { Cookie: bobCookie } })).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/books/${anonUploadId}`, { method: "DELETE", headers: { Cookie: bobCookie } })).status, 404);
  const bobJournal = await (await fetch(`${baseUrl}/api/journal`, { headers: { Cookie: bobCookie } })).json();
  assert.equal(bobJournal.entries.length, 0);
  const bobProg = await (await fetch(`${baseUrl}/api/books/${anonUploadId}/progress`, { headers: { Cookie: bobCookie } })).json();
  assert.equal(bobProg.progress, null);
});

test("createSupabaseAuthProvider uses admin createUser when secret key is configured", async () => {
  const calls: Array<{ url: string; method: string; body?: unknown }> = [];
  const provider = createSupabaseAuthProvider(
    {
      supabaseUrl: "https://proj.supabase.co",
      supabasePublishableKey: "sb_publishable_x",
      supabaseSecretKey: "sb_secret_x",
    },
    async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith("/auth/v1/admin/users")) {
        return new Response(JSON.stringify({ id: "u-123" }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          access_token: "at-1",
          refresh_token: "rt-1",
          expires_in: 3600,
          user: { id: "u-123" },
        }),
        { status: 200 }
      );
    }
  );
  const res = await provider.register("maya", "strongPass1!");
  assert.equal(res.userId, "u-123");
  assert.equal(calls[0].url, "https://proj.supabase.co/auth/v1/admin/users");
  assert.equal((calls[0].body as { email_confirm?: boolean }).email_confirm, true);
  assert.equal(calls[1].url, "https://proj.supabase.co/auth/v1/token?grant_type=password");
});

test("profile stats, change username, and change password work while preserving user data", async (t) => {
  const db = new PGlite();
  t.after(async () => { await db.close(); });
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text UNIQUE);
  `);
  const poolLike = { query: (sql: string, params?: unknown[]) => db.query(sql, params) } as unknown as pg.Pool;
  const uploadStore = await createPostgresUploadStore(poolLike);
  const journalStore = await createPostgresJournalStore(poolLike);
  const progressStore = await createPostgresProgressStore(poolLike);
  const profileStore = await createPostgresProfileStore(poolLike);
  setUploadStore(uploadStore);

  const provider = createFakeAuthProvider();
  const origRegister = provider.register.bind(provider);
  provider.register = async (u, p) => {
    const res = await origRegister(u, p);
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      res.userId,
      usernameToSyntheticEmail(u),
    ]);
    return res;
  };
  const authService = createAuthService(provider, profileStore, { enabled: true, isProduction: false, sessionCacheTtlMs: 0 });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const config = loadConfig({
    SARVAM_MODE: "demo",
    HINDSIGHT_MODE: "demo",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  });
  const server = createApp(config, workflow, {
    authService,
    journalStore,
    progressStore,
    dbReady: true,
    voiceReady: true,
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Register Alice & Bob
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "alice_prof", password: "oldPassword1!" }),
  });
  const aliceId = (await regA.json()).user.id as string;
  const aliceCookie = mergeCookies("", regA.headers.getSetCookie());

  await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "taken_name", password: "bobPassword1!" }),
  });

  // Seed 1 completed book, 1 in-progress book, 1 upload, 1 journal entry
  const uploadId = randomUUID();
  await uploadStore.save(
    aliceId,
    {
      book: {
        id: uploadId,
        title: "My Notes",
        author: "Alice",
        genre: "Uploaded PDF",
        thesis: "Test thesis.",
        reference: "From browser.",
        source: "upload",
        pageCount: 20,
        createdAt: new Date().toISOString(),
      },
      pages: [{ page: 1, text: "Page 1" }],
    },
    null,
    null
  );
  await progressStore.save(aliceId, "on-liberty", { currentPage: 10, totalPages: 10, completed: true });
  await progressStore.save(aliceId, uploadId, { currentPage: 5, totalPages: 20, completed: false });
  await journalStore.upsert(aliceId, {
    id: "j-prof-1",
    bookId: "on-liberty",
    bookTitle: "On Liberty",
    bookAuthor: "Mill",
    bookGenre: "Philosophy",
    thesis: "Harm principle",
    savedAt: new Date().toISOString(),
    mode: "demo",
    turnCount: 1,
    messages: [{ role: "user", content: "Debate note" }],
  });

  const statsRes = await (await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: aliceCookie } })).json();
  assert.deepEqual(statsRes.stats, {
    booksCompleted: 1,
    booksInProgress: 1,
    uploadedBooks: 1,
    savedDebates: 1,
    totalPagesRead: 15,
  });
  assert.equal(statsRes.completedBooks[0].title, "On Liberty");
  assert.equal(statsRes.inProgressBooks[0].title, "My Notes");

  // Duplicate & unchanged username rejected
  assert.equal(
    (
      await fetch(`${baseUrl}/api/profile/username`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: aliceCookie },
        body: JSON.stringify({ username: "taken_name" }),
      })
    ).status,
    409
  );
  assert.equal(
    (
      await fetch(`${baseUrl}/api/profile/username`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: aliceCookie },
        body: JSON.stringify({ username: "alice_prof" }),
      })
    ).status,
    400
  );

  // Rename username -> stats & data remain intact
  const renameRes = await fetch(`${baseUrl}/api/profile/username`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: aliceCookie },
    body: JSON.stringify({ username: "alice_renamed" }),
  });
  assert.equal(renameRes.status, 200);
  assert.equal((await renameRes.json()).user.username, "alice_renamed");

  // Wrong current password rejected
  assert.equal(
    (
      await fetch(`${baseUrl}/api/profile/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: aliceCookie },
        body: JSON.stringify({ currentPassword: "wrongPassword!", newPassword: "newPassword2!" }),
      })
    ).status,
    401
  );

  // Update password -> can log in with NEW username + NEW password and keep all stats!
  const passRes = await fetch(`${baseUrl}/api/profile/password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: aliceCookie },
    body: JSON.stringify({ currentPassword: "oldPassword1!", newPassword: "newPassword2!" }),
  });
  assert.equal(passRes.status, 200);

  const reLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "alice_renamed", password: "newPassword2!" }),
  });
  assert.equal(reLogin.status, 200);
  const afterCookie = mergeCookies("", reLogin.headers.getSetCookie());
  const afterStats = await (await fetch(`${baseUrl}/api/profile`, { headers: { Cookie: afterCookie } })).json();
  assert.equal(afterStats.user.username, "alice_renamed");
  assert.equal(afterStats.stats.uploadedBooks, 1);
  assert.equal(afterStats.stats.booksCompleted, 1);
});

test("rateLimitByIp keys cookieless requests by IP when auth is disabled, health/ready uses pingDb, and CSP header is set", async (t) => {
  let pings = 0;
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const config = loadConfig({ SARVAM_MODE: "demo", HINDSIGHT_MODE: "demo" });
  const server = createApp(config, workflow, {
    voiceReady: true,
    dbReady: true,
    pingDb: async () => {
      pings += 1;
    },
  }).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const readyRes = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(readyRes.status, 200);
  assert.equal(pings, 1);
  const csp = readyRes.headers.get("content-security-policy") ?? "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self' https:\/\/api\.sarvam\.ai/);
  assert.doesNotMatch(csp, /(?:^|[\s;])wss:(?:[\s;]|$)/);
  assert.doesNotMatch(csp, /(?:^|[\s;])ws:(?:[\s;]|$)/);

  // Cookieless calls to /api/settings/sarvam-key (rateLimitByIp 15/min) must hit 429 instead of bypassing per random cookie.
  let saw429 = false;
  for (let i = 0; i < 18; i += 1) {
    const res = await fetch(`${baseUrl}/api/settings/sarvam-key`, { method: "DELETE" });
    if (res.status === 429) {
      saw429 = true;
      break;
    }
  }
  assert.equal(saw429, true);
});
