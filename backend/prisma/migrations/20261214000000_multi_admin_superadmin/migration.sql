DO $$ BEGIN
  CREATE TYPE "AdminRole" AS ENUM ('SUPER_ADMIN', 'ADMIN');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "admins"
  ADD COLUMN IF NOT EXISTS "college" TEXT NOT NULL DEFAULT 'Default College',
  ADD COLUMN IF NOT EXISTS "invite_code" TEXT,
  ADD COLUMN IF NOT EXISTS "role" "AdminRole" NOT NULL DEFAULT 'ADMIN',
  ADD COLUMN IF NOT EXISTS "is_active" BOOLEAN NOT NULL DEFAULT true;

UPDATE "admins"
SET "invite_code" = UPPER(SUBSTRING(MD5("id"), 1, 8))
WHERE "invite_code" IS NULL;

ALTER TABLE "admins" ALTER COLUMN "invite_code" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "admins_invite_code_key" ON "admins"("invite_code");

ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "admin_id" TEXT;
ALTER TABLE "tests" ADD COLUMN IF NOT EXISTS "admin_id" TEXT;

DO $$
DECLARE
  fallback_admin_id TEXT;
BEGIN
  SELECT "id" INTO fallback_admin_id
  FROM "admins"
  WHERE "role" = 'ADMIN'
  ORDER BY "createdAt" ASC
  LIMIT 1;

  IF fallback_admin_id IS NULL THEN
    SELECT "id" INTO fallback_admin_id
    FROM "admins"
    ORDER BY "createdAt" ASC
    LIMIT 1;
  END IF;

  IF fallback_admin_id IS NOT NULL THEN
    UPDATE "students" SET "admin_id" = fallback_admin_id WHERE "admin_id" IS NULL;
    UPDATE "tests" SET "admin_id" = fallback_admin_id WHERE "admin_id" IS NULL;
    UPDATE "documents" d
    SET "uploaded_by" = fallback_admin_id
    WHERE NOT EXISTS (SELECT 1 FROM "admins" a WHERE a."id" = d."uploaded_by");
  END IF;
END $$;

ALTER TABLE "students" ALTER COLUMN "admin_id" SET NOT NULL;
ALTER TABLE "tests" ALTER COLUMN "admin_id" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "students" ADD CONSTRAINT "students_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "tests" ADD CONSTRAINT "tests_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_fkey"
    FOREIGN KEY ("uploaded_by") REFERENCES "admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "students_admin_id_batch_idx" ON "students"("admin_id", "batch");
CREATE INDEX IF NOT EXISTS "students_admin_id_createdAt_idx" ON "students"("admin_id", "createdAt");
CREATE INDEX IF NOT EXISTS "tests_admin_id_created_at_idx" ON "tests"("admin_id", "created_at");
CREATE INDEX IF NOT EXISTS "documents_uploaded_by_created_at_idx" ON "documents"("uploaded_by", "created_at");
