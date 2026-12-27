import {
  extendZodWithOpenApi,
  OpenAPIRegistry,
  OpenApiGeneratorV31,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

interface RouteSpec {
  method: HttpMethod;
  path: string;
  tag: string;
  summary: string;
  successStatus?: number;
  successDescription: string;
  errors?: Array<{ status: number; description: string }>;
  requestBody?: z.ZodType;
  responseSchema?: z.ZodType;
}

export function buildOpenApiSpec() {
  const registry = new OpenAPIRegistry();

  const errorSchema = registry.register("ApiError", z.object({ error: z.string() }));

  const healthSchema = registry.register(
    "HealthStatus",
    z.object({
      status: z.literal("ok"),
      mode: z.enum(["demo", "live"]),
      memoryMode: z.string().optional(),
      voiceReady: z.boolean(),
      dbReady: z.boolean(),
      authEnabled: z.boolean(),
    })
  );

  const flashcardSchema = registry.register(
    "Flashcard",
    z.object({
      id: z.string(),
      bookId: z.string(),
      front: z.string(),
      back: z.string(),
      sourcePage: z.number().int().optional(),
      dueAt: z.string(),
      stability: z.number(),
      difficulty: z.number(),
      reps: z.number().int(),
      lapses: z.number().int(),
      state: z.number().int(),
      lastReviewedAt: z.string().optional(),
      createdAt: z.string(),
    })
  );

  const searchHitSchema = registry.register(
    "SearchHit",
    z.object({
      id: z.string(),
      kind: z.enum(["book", "upload", "journal", "passage"]),
      bookId: z.string(),
      title: z.string(),
      subtitle: z.string().optional(),
      snippet: z.string(),
      page: z.number().int().optional(),
      score: z.number(),
      matchedBy: z.enum(["lexical", "vector", "hybrid"]),
    })
  );

  const createFlashcardBody = z.object({
    bookId: z.string().min(1),
    front: z.string().min(1),
    back: z.string().min(1),
    sourcePage: z.number().int().min(1).optional(),
  });

  const reviewFlashcardBody = z.object({
    rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  });

  const deleteAccountBody = z.object({
    confirm: z.literal("DELETE_MY_ACCOUNT"),
  });

  const webImportBody = z.object({
    url: z.string().url(),
  });

  registry.registerComponent("securitySchemes", "sessionCookie", {
    type: "apiKey",
    in: "cookie",
    name: "shruti_at",
  });
  registry.registerComponent("securitySchemes", "metricsBearer", {
    type: "http",
    scheme: "bearer",
  });

  const routes: RouteSpec[] = [
    // Health & Docs
    {
      method: "get",
      path: "/api/health",
      tag: "Health",
      summary: "Basic server health and feature flags",
      successDescription: "Health status",
      responseSchema: healthSchema,
    },
    {
      method: "get",
      path: "/api/health/ready",
      tag: "Health",
      summary: "Readiness probe including database ping",
      successDescription: "Ready",
      errors: [{ status: 503, description: "Database unavailable" }],
    },
    {
      method: "get",
      path: "/api/metrics",
      tag: "Health",
      summary: "Prometheus metrics (requires METRICS_TOKEN bearer token)",
      successDescription: "Prometheus text exposition",
      errors: [{ status: 401, description: "Unauthorized" }],
    },
    {
      method: "get",
      path: "/api/openapi.json",
      tag: "Health",
      summary: "OpenAPI 3.1 contract",
      successDescription: "OpenAPI document",
    },

    // Auth
    {
      method: "get",
      path: "/api/auth/me",
      tag: "Auth",
      summary: "Resolve active session",
      successDescription: "Session status",
    },
    {
      method: "post",
      path: "/api/auth/register",
      tag: "Auth",
      summary: "Create a new reader account",
      successStatus: 201,
      successDescription: "Account created",
      errors: [
        { status: 400, description: "Invalid input" },
        { status: 409, description: "Username taken" },
      ],
    },
    {
      method: "post",
      path: "/api/auth/login",
      tag: "Auth",
      summary: "Sign in with username and password",
      successDescription: "Signed in",
      errors: [{ status: 401, description: "Invalid credentials" }],
    },
    {
      method: "post",
      path: "/api/auth/logout",
      tag: "Auth",
      summary: "Sign out and clear session Sarvam key",
      successDescription: "Signed out",
    },

    // Profile & GDPR
    {
      method: "get",
      path: "/api/profile",
      tag: "Profile",
      summary: "Reading stats and progress summary",
      successDescription: "Profile stats",
      errors: [{ status: 401, description: "Unauthorized" }],
    },
    {
      method: "patch",
      path: "/api/profile/username",
      tag: "Profile",
      summary: "Change username",
      successDescription: "Updated user",
    },
    {
      method: "post",
      path: "/api/profile/password",
      tag: "Profile",
      summary: "Change password",
      successDescription: "Password updated",
    },
    {
      method: "get",
      path: "/api/account/export",
      tag: "Profile",
      summary: "Export all reader data as GDPR-compliant JSON",
      successDescription: "JSON account export",
    },
    {
      method: "delete",
      path: "/api/account",
      tag: "Profile",
      summary: "Delete reader data (journal, uploads, flashcards, memory, session key)",
      successDescription: "Account data deleted",
      requestBody: deleteAccountBody,
      errors: [{ status: 400, description: "Missing confirmation body" }],
    },

    // Books & Ingestion
    {
      method: "get",
      path: "/api/catalog",
      tag: "Books",
      summary: "List curated catalog books (public)",
      successDescription: "Array of curated Book objects",
    },
    {
      method: "get",
      path: "/api/books",
      tag: "Books",
      summary: "List curated books plus reader uploads",
      successDescription: "Array of Book objects",
    },
    {
      method: "post",
      path: "/api/books/upload",
      tag: "Books",
      summary: "Upload a PDF book (max 20 MB, multipart field 'file')",
      successStatus: 201,
      successDescription: "Uploaded Book metadata",
      errors: [
        { status: 400, description: "Invalid file" },
        { status: 422, description: "Unprocessable PDF" },
      ],
    },
    {
      method: "post",
      path: "/api/books/import",
      tag: "Books",
      summary: "Import DOCX, EPUB, Markdown, TXT file or SSRF-safe web article URL",
      successStatus: 201,
      successDescription: "Parsed document and semantic chunks",
      requestBody: webImportBody,
      errors: [
        { status: 400, description: "Invalid URL or payload" },
        { status: 415, description: "Unsupported format" },
        { status: 422, description: "Unprocessable document" },
      ],
    },
    {
      method: "delete",
      path: "/api/books/{id}",
      tag: "Books",
      summary: "Delete an uploaded book",
      successDescription: "Deleted",
      errors: [{ status: 404, description: "Not found" }],
    },
    {
      method: "get",
      path: "/api/books/{id}/reading",
      tag: "Books",
      summary: "Read extracted pages and structure",
      successDescription: "Pages and structure",
      errors: [{ status: 404, description: "Not found" }],
    },
    {
      method: "get",
      path: "/api/books/{id}/pdf",
      tag: "Books",
      summary: "Stream original uploaded PDF with RFC 9110 byte ranges",
      successDescription: "PDF bytes",
      errors: [{ status: 416, description: "Range not satisfiable" }],
    },
    {
      method: "get",
      path: "/api/books/{id}/pages",
      tag: "Books",
      summary: "Paginated text pages lookup",
      successDescription: "BookPagesResponse",
    },
    {
      method: "get",
      path: "/api/books/{id}/cover",
      tag: "Books",
      summary: "Uploaded book cover image",
      successDescription: "Image bytes",
    },
    {
      method: "get",
      path: "/api/books/{id}/progress",
      tag: "Books",
      summary: "Get reading progress",
      successDescription: "ReadingProgress",
    },
    {
      method: "put",
      path: "/api/books/{id}/progress",
      tag: "Books",
      summary: "Save reading progress",
      successDescription: "Saved ReadingProgress",
    },
    {
      method: "patch",
      path: "/api/books/{id}/structure",
      tag: "Books",
      summary: "Override PDF story start/end pages",
      successDescription: "Updated Book",
    },
    {
      method: "patch",
      path: "/api/books/{id}/upload-section",
      tag: "Books",
      summary: "Assign upload to a custom section",
      successDescription: "Updated Book",
    },

    // Hybrid Search
    {
      method: "get",
      path: "/api/search",
      tag: "Search",
      summary: "Hybrid BM25 + vector RRF search across catalog, uploads, and journal",
      successDescription: "Hybrid search hits",
      responseSchema: z.object({
        query: z.string(),
        hits: z.array(searchHitSchema),
        provider: z.string(),
        indexedCount: z.number().int().optional(),
      }),
    },

    // SRS Flashcards & Export
    {
      method: "get",
      path: "/api/flashcards",
      tag: "Flashcards",
      summary: "List reader flashcards (optional dueOnly and bookId filters)",
      successDescription: "Flashcards list",
      responseSchema: z.object({ flashcards: z.array(flashcardSchema), persistent: z.boolean() }),
    },
    {
      method: "post",
      path: "/api/flashcards",
      tag: "Flashcards",
      summary: "Create a new FSRS flashcard",
      successStatus: 201,
      successDescription: "Created flashcard",
      requestBody: createFlashcardBody,
      responseSchema: z.object({ flashcard: flashcardSchema }),
    },
    {
      method: "post",
      path: "/api/flashcards/{id}/review",
      tag: "Flashcards",
      summary: "Schedule next FSRS review using rating 1-4",
      successDescription: "Updated flashcard",
      requestBody: reviewFlashcardBody,
      responseSchema: z.object({ flashcard: flashcardSchema }),
      errors: [{ status: 404, description: "Not found" }],
    },
    {
      method: "delete",
      path: "/api/flashcards/{id}",
      tag: "Flashcards",
      summary: "Delete a flashcard",
      successDescription: "Deleted",
      errors: [{ status: 404, description: "Not found" }],
    },
    {
      method: "get",
      path: "/api/export/obsidian",
      tag: "Flashcards",
      summary: "Download Obsidian-ready Markdown vault ZIP of journal entries and flashcards",
      successDescription: "ZIP archive bytes",
    },

    // Voice & Settings
    {
      method: "get",
      path: "/api/voice/options",
      tag: "Voice",
      summary: "Available TTS models, speakers, languages, and ranges",
      successDescription: "VoiceOptionsResponse",
    },
    {
      method: "post",
      path: "/api/voice/preview",
      tag: "Voice",
      summary: "Synthesize a short MP3 voice preview",
      successDescription: "audio/mpeg stream",
    },
    {
      method: "post",
      path: "/api/voice/speak",
      tag: "Voice",
      summary: "Synthesize up to 2,000 characters as chunked MP3 base64",
      successDescription: "Chunked audio/mpeg payload",
    },
    {
      method: "get",
      path: "/api/settings/sarvam-key",
      tag: "Settings",
      summary: "Get masked BYOK Sarvam key status",
      successDescription: "SarvamKeyStatus",
    },
    {
      method: "post",
      path: "/api/settings/sarvam-key",
      tag: "Settings",
      summary: "Store encrypted BYOK Sarvam key for current session",
      successDescription: "SarvamKeyStatus",
    },
    {
      method: "delete",
      path: "/api/settings/sarvam-key",
      tag: "Settings",
      summary: "Clear session BYOK Sarvam key",
      successDescription: "SarvamKeyStatus",
    },

    // Journal
    {
      method: "get",
      path: "/api/journal",
      tag: "Journal",
      summary: "List saved debate journal entries",
      successDescription: "Journal entries",
    },
    {
      method: "post",
      path: "/api/journal",
      tag: "Journal",
      summary: "Create or update a journal entry",
      successStatus: 201,
      successDescription: "Saved entry",
    },
    {
      method: "patch",
      path: "/api/journal/{id}",
      tag: "Journal",
      summary: "Update takeaway note",
      successDescription: "Updated entry",
    },
    {
      method: "delete",
      path: "/api/journal/{id}",
      tag: "Journal",
      summary: "Delete a journal entry",
      successDescription: "Deleted",
    },

    // Translate & Debate
    {
      method: "post",
      path: "/api/translate",
      tag: "Translate",
      summary: "Translate text via Sarvam Mayura/Translate or prompt adaptation",
      successDescription: "TranslateResponse",
    },
    {
      method: "post",
      path: "/api/debate",
      tag: "Debate",
      summary: "Evidence-grounded Socratic debate turn (supports optional persona)",
      successDescription: "DebateResponse",
    },
    {
      method: "post",
      path: "/api/digest",
      tag: "Debate",
      summary: "Generate voice-ready book digest",
      successDescription: "DigestResponse",
    },
    {
      method: "post",
      path: "/api/recap",
      tag: "Debate",
      summary: "Generate structured debate recap",
      successDescription: "RecapResponse",
    },

    // Memory & Groups
    {
      method: "post",
      path: "/api/memory/retain",
      tag: "Memory",
      summary: "Queue debate stance retention",
      successStatus: 202,
      successDescription: "Accepted",
    },
    {
      method: "get",
      path: "/api/memory/reflect",
      tag: "Memory",
      summary: "Reflect on cross-book reading journey",
      successDescription: "MemoryReflectionResponse",
    },
    {
      method: "delete",
      path: "/api/memory",
      tag: "Memory",
      summary: "Clear private reader memory bank",
      successDescription: "Cleared",
    },
    {
      method: "post",
      path: "/api/groups/nominate",
      tag: "Groups",
      summary: "Nominate distilled claim for book club",
      successStatus: 201,
      successDescription: "GroupMemoryItem",
    },
    {
      method: "get",
      path: "/api/groups/{bookId}/queue",
      tag: "Groups",
      summary: "List group review queue (x-group-code header)",
      successDescription: "Queue items",
    },
    {
      method: "post",
      path: "/api/groups/{bookId}/review",
      tag: "Groups",
      summary: "Approve or reject a nominated group claim",
      successDescription: "Updated item",
    },
    {
      method: "get",
      path: "/api/groups/{bookId}/digest",
      tag: "Groups",
      summary: "Generate book-club digest weaving approved tensions",
      successDescription: "DigestResponse",
    },
  ];

  for (const route of routes) {
    const status = String(route.successStatus ?? 200);
    const responses: Record<
      string,
      { description: string; content?: { "application/json": { schema: z.ZodType } } }
    > = {
      [status]: route.responseSchema
        ? {
            description: route.successDescription,
            content: { "application/json": { schema: route.responseSchema } },
          }
        : { description: route.successDescription },
    };
    for (const err of route.errors ?? []) {
      responses[String(err.status)] = {
        description: err.description,
        content: { "application/json": { schema: errorSchema } },
      };
    }

    registry.registerPath({
      method: route.method,
      path: route.path,
      tags: [route.tag],
      summary: route.summary,
      request: route.requestBody
        ? {
            body: {
              content: { "application/json": { schema: route.requestBody } },
            },
          }
        : undefined,
      responses,
    });
  }

  const generator = new OpenApiGeneratorV31(registry.definitions);
  const doc = generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Shruti (Socratic-BookTale) API",
      version: "2.0.0",
      description:
        "Evidence-grounded AI reading, Indic voice narration, Socratic debate, multi-format ingestion, hybrid search, FSRS flashcards, and cross-book memory platform.",
    },
    servers: [{ url: "/", description: "Current server" }],
    tags: [
      { name: "Health" },
      { name: "Auth" },
      { name: "Profile" },
      { name: "Books" },
      { name: "Search" },
      { name: "Flashcards" },
      { name: "Debate" },
      { name: "Voice" },
      { name: "Translate" },
      { name: "Journal" },
      { name: "Memory" },
      { name: "Groups" },
      { name: "Settings" },
    ],
  });
  return {
    ...doc,
    paths: doc.paths ?? {},
    components: {
      ...(doc.components ?? {}),
      securitySchemes: doc.components?.securitySchemes ?? {},
    },
  };
}
