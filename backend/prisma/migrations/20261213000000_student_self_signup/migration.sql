ALTER TABLE "students" ALTER COLUMN "dob_hash" SET DEFAULT 'none';
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "password_hash" TEXT;
CREATE INDEX IF NOT EXISTS "students_batch_idx" ON "students"("batch");
ALTER TABLE "tests" ADD COLUMN IF NOT EXISTS "assign_all" BOOLEAN NOT NULL DEFAULT false;
