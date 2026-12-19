-- Allow admin-added and CSV-imported students without requiring an email address.
ALTER TABLE "students" ALTER COLUMN "email" DROP NOT NULL;
