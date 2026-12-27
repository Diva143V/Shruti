-- 0003_flashcard_fsrs_fields.sql
-- Adds remaining FSRS state fields to book_tale_flashcards for lossless Postgres persistence.
ALTER TABLE public.book_tale_flashcards
  ADD COLUMN IF NOT EXISTS scheduled_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS learning_steps integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS state integer NOT NULL DEFAULT 0;
