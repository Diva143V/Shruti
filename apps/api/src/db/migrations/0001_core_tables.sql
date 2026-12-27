-- 0001_core_tables.sql
-- Versioned baseline matching Shruti's existing Postgres stores.
-- Every table enables Row Level Security and revokes PostgREST public/anon/authenticated access.

CREATE TABLE IF NOT EXISTS public.book_tale_memory_guard (
  id integer PRIMARY KEY
);
INSERT INTO public.book_tale_memory_guard (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.book_tale_memory_banks (
  bank_id text PRIMARY KEY,
  data jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS public.book_tale_journal_entries (
  owner_hash text NOT NULL,
  id text NOT NULL,
  book_id text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL,
  PRIMARY KEY (owner_hash, id)
);
CREATE INDEX IF NOT EXISTS book_tale_journal_owner_saved_idx
  ON public.book_tale_journal_entries (owner_hash, saved_at DESC);

CREATE TABLE IF NOT EXISTS public.book_tale_reading_progress (
  owner_hash text NOT NULL,
  book_id text NOT NULL,
  current_page integer NOT NULL CHECK (current_page >= 1),
  total_pages integer NOT NULL CHECK (total_pages >= 1),
  completed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_hash, book_id)
);
CREATE INDEX IF NOT EXISTS idx_book_tale_reading_progress_owner_updated
  ON public.book_tale_reading_progress (owner_hash, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.book_tale_uploads (
  owner_hash text NOT NULL,
  id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  book jsonb NOT NULL,
  pages jsonb NOT NULL,
  cover_mime text,
  cover_data bytea,
  PRIMARY KEY (owner_hash, id)
);
CREATE INDEX IF NOT EXISTS book_tale_uploads_owner_created_idx
  ON public.book_tale_uploads (owner_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS public.book_tale_upload_files (
  owner_hash text NOT NULL,
  id text NOT NULL,
  mime text NOT NULL DEFAULT 'application/pdf',
  byte_size integer NOT NULL,
  pdf_data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_hash, id),
  FOREIGN KEY (owner_hash, id)
    REFERENCES public.book_tale_uploads (owner_hash, id)
    ON DELETE CASCADE
);

ALTER TABLE public.book_tale_memory_guard ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_tale_memory_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_tale_journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_tale_reading_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_tale_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_tale_upload_files ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.book_tale_memory_guard FROM PUBLIC;
REVOKE ALL ON public.book_tale_memory_banks FROM PUBLIC;
REVOKE ALL ON public.book_tale_journal_entries FROM PUBLIC;
REVOKE ALL ON public.book_tale_reading_progress FROM PUBLIC;
REVOKE ALL ON public.book_tale_uploads FROM PUBLIC;
REVOKE ALL ON public.book_tale_upload_files FROM PUBLIC;

DO $$
DECLARE
  tbl text;
  role_name text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'public.book_tale_memory_guard',
    'public.book_tale_memory_banks',
    'public.book_tale_journal_entries',
    'public.book_tale_reading_progress',
    'public.book_tale_uploads',
    'public.book_tale_upload_files'
  ] LOOP
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON %s FROM %I', tbl, role_name);
      END IF;
    END LOOP;
  END LOOP;
END
$$;

-- Supabase Auth profile table: only created when auth.users exists so this
-- baseline stays runnable on vanilla Postgres and PGlite test instances.
DO $$
DECLARE
  role_name text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'auth' AND table_name = 'users'
  ) THEN
    CREATE TABLE IF NOT EXISTS public.book_tale_profiles (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      username text NOT NULL UNIQUE
        CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_book_tale_profiles_username_lower
      ON public.book_tale_profiles (lower(username));
    ALTER TABLE public.book_tale_profiles ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.book_tale_profiles FROM PUBLIC;
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON public.book_tale_profiles FROM %I', role_name);
      END IF;
    END LOOP;
  END IF;
END
$$;
