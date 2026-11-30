import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { isR2Configured, parseStorageKey, uploadToR2 } from "./storage";

export interface MigrateOptions {
  dryRun?: boolean;
  includeLocal?: boolean;
  batchSize?: number;
}

export interface MigrateSummary {
  scanned: number;
  migrated: number;
  bytesMigrated: number;
  failed: number;
  dryRun: boolean;
}

const localRoot = () => path.resolve(process.env.STORAGE_DIR ?? "./storage");

/**
 * Moves documents stored in PostgreSQL (`db:...`) — and optionally local disk (`local:...` or legacy
 * bare keys when `includeLocal` is set) — into the configured R2 bucket. Safe to re-run: uploads to
 * R2 first, then updates `documents.path` to `r2:...` and deletes the `document_blobs` row.
 */
export async function migrateDocumentsToR2(opts: MigrateOptions = {}): Promise<MigrateSummary> {
  const dryRun = Boolean(opts.dryRun);
  const includeLocal = Boolean(opts.includeLocal);
  const batchSize = Math.max(1, Math.min(opts.batchSize ?? 50, 500));

  if (!dryRun && !isR2Configured()) {
    throw new Error("R2_* environment variables must all be set before migrating");
  }

  let scanned = 0;
  let migrated = 0;
  let bytesMigrated = 0;
  let failed = 0;
  let cursor: string | undefined;

  while (true) {
    const docs = await db.document.findMany({
      where: includeLocal ? { NOT: { path: { startsWith: "r2:" } } } : { path: { startsWith: "db:" } },
      orderBy: { id: "asc" },
      take: batchSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, path: true, mime: true },
    });
    if (docs.length === 0) break;
    cursor = docs[docs.length - 1].id;

    for (const doc of docs) {
      scanned++;
      try {
        const parsed = parseStorageKey(doc.path);
        if (parsed.backend === "r2") continue;
        if (parsed.backend !== "db" && !includeLocal) continue;

        let buf: Buffer;
        if (parsed.backend === "db") {
          const blob = await db.documentBlob.findUnique({ where: { key: parsed.storageKey }, select: { data: true, sizeBytes: true } });
          if (!blob) throw new Error(`Missing document_blobs row for ${doc.id}`);
          if (dryRun) {
            migrated++;
            bytesMigrated += blob.sizeBytes;
            continue;
          }
          buf = Buffer.from(blob.data);
        } else {
          buf = await readFile(path.join(localRoot(), parsed.rawKey));
          if (dryRun) {
            migrated++;
            bytesMigrated += buf.length;
            continue;
          }
        }

        const newKey = await uploadToR2(parsed.rawKey, buf, doc.mime);
        await db.$transaction([
          db.document.update({ where: { id: doc.id }, data: { path: newKey } }),
          ...(parsed.backend === "db" ? [db.documentBlob.deleteMany({ where: { key: parsed.storageKey } })] : []),
        ]);
        migrated++;
        bytesMigrated += buf.length;
      } catch (e) {
        failed++;
        console.error("storage migration failed for document", doc.id, e);
      }
    }
  }

  return { scanned, migrated, bytesMigrated, failed, dryRun };
}
