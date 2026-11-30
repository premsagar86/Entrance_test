import { db } from "../src/lib/db";
import { migrateDocumentsToR2 } from "../src/lib/storage-migration";

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const includeLocal = args.has("--include-local");

migrateDocumentsToR2({ dryRun, includeLocal })
  .then((r) => {
    const mode = r.dryRun ? "dry-run: would migrate" : "migrated";
    console.log(`storage: ${mode} ${r.migrated}/${r.scanned} documents (${r.bytesMigrated} bytes, ${r.failed} failed)`);
    if (r.failed > 0) process.exitCode = 1;
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
