-- Enable trigram indexing so case-insensitive substring/word title searches (ILIKE '%word%')
-- use a GIN index instead of scanning every row as task lists grow.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "Task_title_trgm_idx"
  ON "Task" USING GIN ("title" gin_trgm_ops)
  WHERE "deletedAt" IS NULL;
