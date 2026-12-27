import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  customType,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const memoryGuard = pgTable("book_tale_memory_guard", {
  id: integer("id").primaryKey(),
});

export const memoryBanks = pgTable("book_tale_memory_banks", {
  bankId: text("bank_id").primaryKey(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
});

export const journalEntries = pgTable(
  "book_tale_journal_entries",
  {
    ownerHash: text("owner_hash").notNull(),
    id: text("id").notNull(),
    bookId: text("book_id").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.id] }),
    index("book_tale_journal_owner_saved_idx").on(table.ownerHash, table.savedAt.desc()),
  ]
);

export const readingProgress = pgTable(
  "book_tale_reading_progress",
  {
    ownerHash: text("owner_hash").notNull(),
    bookId: text("book_id").notNull(),
    currentPage: integer("current_page").notNull(),
    totalPages: integer("total_pages").notNull(),
    completed: boolean("completed").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.bookId] }),
    index("idx_book_tale_reading_progress_owner_updated").on(
      table.ownerHash,
      table.updatedAt.desc()
    ),
    check("reading_progress_current_page_pos", sql`${table.currentPage} >= 1`),
    check("reading_progress_total_pages_pos", sql`${table.totalPages} >= 1`),
  ]
);

export const uploads = pgTable(
  "book_tale_uploads",
  {
    ownerHash: text("owner_hash").notNull(),
    id: text("id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    book: jsonb("book").$type<Record<string, unknown>>().notNull(),
    pages: jsonb("pages").$type<unknown[]>().notNull(),
    coverMime: text("cover_mime"),
    coverData: bytea("cover_data"),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.id] }),
    index("book_tale_uploads_owner_created_idx").on(table.ownerHash, table.createdAt.desc()),
  ]
);

export const uploadFiles = pgTable(
  "book_tale_upload_files",
  {
    ownerHash: text("owner_hash").notNull(),
    id: text("id").notNull(),
    mime: text("mime").notNull().default("application/pdf"),
    byteSize: integer("byte_size").notNull(),
    pdfData: bytea("pdf_data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.id] }),
    foreignKey({
      columns: [table.ownerHash, table.id],
      foreignColumns: [uploads.ownerHash, uploads.id],
    }).onDelete("cascade"),
  ]
);

// --- V2 Feature Tables (0002_v2_features.sql) ---

export const annotations = pgTable(
  "book_tale_annotations",
  {
    ownerHash: text("owner_hash").notNull(),
    id: text("id").notNull(),
    bookId: text("book_id").notNull(),
    page: integer("page").notNull(),
    color: text("color").notNull().default("amber"),
    quoteText: text("quote_text").notNull(),
    note: text("note"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.id] }),
    index("idx_annotations_owner_book").on(table.ownerHash, table.bookId, table.page),
    check("annotations_page_pos", sql`${table.page} >= 1`),
    check("annotations_color_valid", sql`${table.color} IN ('amber', 'sage', 'rose', 'ink')`),
  ]
);

export const flashcards = pgTable(
  "book_tale_flashcards",
  {
    ownerHash: text("owner_hash").notNull(),
    id: text("id").notNull(),
    bookId: text("book_id").notNull(),
    front: text("front").notNull(),
    back: text("back").notNull(),
    sourcePage: integer("source_page"),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
    stability: doublePrecision("stability").notNull().default(1.0),
    difficulty: doublePrecision("difficulty").notNull().default(5.0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    learningSteps: integer("learning_steps").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    state: integer("state").notNull().default(0),
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerHash, table.id] }),
    index("idx_flashcards_owner_due").on(table.ownerHash, table.dueAt.asc()),
  ]
);

export const encryptedKeys = pgTable(
  "book_tale_encrypted_keys",
  {
    ownerHash: text("owner_hash").notNull(),
    provider: text("provider").notNull().default("sarvam"),
    envelope: text("envelope").notNull(),
    masked: text("masked").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.ownerHash, table.provider] })]
);

export const usageEvents = pgTable(
  "book_tale_usage_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    ownerHash: text("owner_hash").notNull(),
    requestId: text("request_id"),
    eventType: text("event_type").notNull(),
    provider: text("provider").notNull().default("sarvam"),
    model: text("model"),
    units: integer("units").notNull(),
    unitKind: text("unit_kind").notNull(),
    estimatedCostUsd: doublePrecision("estimated_cost_usd").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_usage_events_owner_created").on(table.ownerHash, table.createdAt.desc()),
    check(
      "usage_events_type_valid",
      sql`${table.eventType} IN ('llm', 'tts', 'stt', 'translate', 'ocr')`
    ),
    check("usage_events_units_non_neg", sql`${table.units} >= 0`),
    check(
      "usage_events_unit_kind_valid",
      sql`${table.unitKind} IN ('tokens', 'chars', 'seconds', 'pages')`
    ),
  ]
);

export const pronunciationGlossary = pgTable(
  "book_tale_pronunciation_glossary",
  {
    ownerHash: text("owner_hash").notNull(),
    term: text("term").notNull(),
    phonetic: text("phonetic").notNull(),
    languageCode: text("language_code").notNull().default("en-IN"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.ownerHash, table.term, table.languageCode] })]
);

export const groupClubs = pgTable(
  "book_tale_group_clubs",
  {
    id: text("id").primaryKey(),
    groupHash: text("group_hash").notNull(),
    name: text("name").notNull(),
    ownerHash: text("owner_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique("book_tale_group_clubs_group_hash_unique").on(table.groupHash)]
);

export const groupMembers = pgTable(
  "book_tale_group_members",
  {
    clubId: text("club_id")
      .notNull()
      .references(() => groupClubs.id, { onDelete: "cascade" }),
    ownerHash: text("owner_hash").notNull(),
    role: text("role").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.clubId, table.ownerHash] }),
    check("group_members_role_valid", sql`${table.role} IN ('owner', 'moderator', 'member')`),
  ]
);

export const groupAuditLogs = pgTable(
  "book_tale_group_audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    clubId: text("club_id")
      .notNull()
      .references(() => groupClubs.id, { onDelete: "cascade" }),
    actorHash: text("actor_hash").notNull(),
    action: text("action").notNull(),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_group_audit_club_created").on(table.clubId, table.createdAt.desc())]
);

// Note: public.book_tale_profiles references Supabase auth.users(id) and is
// created conditionally in 0001_core_tables.sql when auth.users exists.
export const profiles = pgTable("book_tale_profiles", {
  userId: text("user_id").primaryKey(),
  username: text("username").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
