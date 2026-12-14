-- AlterTable
ALTER TABLE "students" ADD COLUMN "year" INTEGER;

-- AlterTable
ALTER TABLE "tests" ADD COLUMN "assign_year" INTEGER;

-- CreateIndex
CREATE INDEX "students_admin_id_year_batch_idx" ON "students"("admin_id", "year", "batch");
