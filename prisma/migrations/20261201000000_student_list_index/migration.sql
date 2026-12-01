-- Fast paginated student listing and finished-attempt lookups.
CREATE INDEX IF NOT EXISTS "students_createdAt_idx" ON "students"("createdAt");
CREATE INDEX IF NOT EXISTS "attempts_status_submitted_at_idx" ON "attempts"("status", "submitted_at");
