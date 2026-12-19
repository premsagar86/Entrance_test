-- Store an optional per-test YouTube explanation link attached by admins before or after results.
ALTER TABLE "tests" ADD COLUMN IF NOT EXISTS "explanation_url" TEXT;
