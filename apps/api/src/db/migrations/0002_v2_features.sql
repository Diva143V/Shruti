-- 0002_v2_features.sql
-- Additive v2 schema: highlights/annotations, FSRS flashcards, encrypted BYOK keys,
-- usage metering, pronunciation glossary, and RBAC-ready book clubs.
-- Note: pgvector column & FTS generated columns remain opt-in where supported.

CREATE TABLE IF NOT EXISTS public.book_tale_annotations (
  owner_hash text NOT NULL,
  id text NOT NULL,
  book_id text NOT NULL,
  page integer NOT NULL CHECK (page >= 1),
  color text NOT NULL DEFAULT 'amber' CHECK (color IN ('amber', 'sage', 'rose', 'ink')),
  quote_text text NOT NULL,
  note text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_hash, id)
);
CREATE INDEX IF NOT EXISTS idx_annotations_owner_book
  ON public.book_tale_annotations (owner_hash, book_id, page);

CREATE TABLE IF NOT EXISTS public.book_tale_flashcards (
  owner_hash text NOT NULL,
  id text NOT NULL,
  book_id text NOT NULL,
  front text NOT NULL,
  back text NOT NULL,
  source_page integer,
  due_at timestamptz NOT NULL DEFAULT now(),
  stability double precision NOT NULL DEFAULT 1.0,
  difficulty double precision NOT NULL DEFAULT 5.0,
  reps integer NOT NULL DEFAULT 0,
  lapses integer NOT NULL DEFAULT 0,
  last_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_hash, id)
);
CREATE INDEX IF NOT EXISTS idx_flashcards_owner_due
  ON public.book_tale_flashcards (owner_hash, due_at ASC);

CREATE TABLE IF NOT EXISTS public.book_tale_encrypted_keys (
  owner_hash text NOT NULL,
  provider text NOT NULL DEFAULT 'sarvam',
  envelope text NOT NULL,
  masked text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  PRIMARY KEY (owner_hash, provider)
);

CREATE TABLE IF NOT EXISTS public.book_tale_usage_events (
  id bigserial PRIMARY KEY,
  owner_hash text NOT NULL,
  request_id text,
  event_type text NOT NULL CHECK (event_type IN ('llm', 'tts', 'stt', 'translate', 'ocr')),
  provider text NOT NULL DEFAULT 'sarvam',
  model text,
  units integer NOT NULL CHECK (units >= 0),
  unit_kind text NOT NULL CHECK (unit_kind IN ('tokens', 'chars', 'seconds', 'pages')),
  estimated_cost_usd double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_usage_events_owner_created
  ON public.book_tale_usage_events (owner_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS public.book_tale_pronunciation_glossary (
  owner_hash text NOT NULL,
  term text NOT NULL,
  phonetic text NOT NULL,
  language_code text NOT NULL DEFAULT 'en-IN',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_hash, term, language_code)
);

CREATE TABLE IF NOT EXISTS public.book_tale_group_clubs (
  id text PRIMARY KEY,
  group_hash text NOT NULL UNIQUE,
  name text NOT NULL,
  owner_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.book_tale_group_members (
  club_id text NOT NULL REFERENCES public.book_tale_group_clubs(id) ON DELETE CASCADE,
  owner_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'moderator', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, owner_hash)
);

CREATE TABLE IF NOT EXISTS public.book_tale_group_audit_logs (
  id bigserial PRIMARY KEY,
  club_id text NOT NULL REFERENCES public.book_tale_group_clubs(id) ON DELETE CASCADE,
  actor_hash text NOT NULL,
  action text NOT NULL,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_group_audit_club_created
  ON public.book_tale_group_audit_logs (club_id, created_at DESC);

DO $$
DECLARE
  tbl text;
  role_name text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'public.book_tale_annotations',
    'public.book_tale_flashcards',
    'public.book_tale_encrypted_keys',
    'public.book_tale_usage_events',
    'public.book_tale_pronunciation_glossary',
    'public.book_tale_group_clubs',
    'public.book_tale_group_members',
    'public.book_tale_group_audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC', tbl);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON %s FROM %I', tbl, role_name);
      END IF;
    END LOOP;
  END LOOP;
END
$$;
