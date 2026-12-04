import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { db } from "./db.js";
import { MAX_UPLOAD_BYTES } from "./upload/validate.js";

/**
 * File storage with seamless bucket migration:
 * - When R2_* is configured, files are stored in Cloudflare R2 under key `r2:<hex>.<ext>`.
 * - Otherwise (unless STORAGE_BACKEND=local), small documents are stored in PostgreSQL (`document_blobs`)
 *   under key `db:<hex>.<ext>`, which works on both serverless hosts (Vercel) and multi-replica servers.
 * - Bare `<hex>.<ext>` keys are supported as legacy keys (R2 if configured, else local STORAGE_DIR).
 */
const localRoot = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage");

let cachedR2: { sig: string; s3: S3Client; bucket: string } | null = null;
function r2(): { s3: S3Client; bucket: string } | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY, R2_SECRET_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY || !R2_SECRET_KEY || !R2_BUCKET) return null;
  const sig = `${R2_ACCOUNT_ID}:${R2_ACCESS_KEY}:${R2_SECRET_KEY}:${R2_BUCKET}`;
  if (!cachedR2 || cachedR2.sig !== sig) {
    cachedR2 = {
      sig,
      bucket: R2_BUCKET,
      s3: new S3Client({
        region: "auto",
        endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: R2_ACCESS_KEY, secretAccessKey: R2_SECRET_KEY },
      }),
    };
  }
  return { s3: cachedR2.s3, bucket: cachedR2.bucket };
}

export const isR2Configured = () => r2() !== null;

export type StorageBackend = "db" | "r2" | "local" | "legacy";

export interface ParsedStorageKey {
  backend: StorageBackend;
  rawKey: string;
  storageKey: string;
}

const RAW_KEY_RE = /^[a-f0-9]{32}\.[a-z0-9]+$/;
const PREFIXED_KEY_RE = /^(db|r2|local):([a-f0-9]{32}\.[a-z0-9]+)$/;

export function parseStorageKey(key: string): ParsedStorageKey {
  const prefixed = PREFIXED_KEY_RE.exec(key);
  if (prefixed) {
    return { backend: prefixed[1] as "db" | "r2" | "local", rawKey: prefixed[2], storageKey: key };
  }
  if (RAW_KEY_RE.test(key)) {
    return { backend: "legacy", rawKey: key, storageKey: key };
  }
  throw new Error("Invalid storage key");
}

function maxDbBytes(): number {
  const raw = process.env.STORAGE_DB_MAX_BYTES?.trim();
  if (!raw) return MAX_UPLOAD_BYTES;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : MAX_UPLOAD_BYTES;
}

/** Uploads bytes directly to R2 under `rawKey` and returns the canonical `r2:<rawKey>` storage key. */
export async function uploadToR2(rawKey: string, buf: Buffer, contentType?: string): Promise<string> {
  if (!RAW_KEY_RE.test(rawKey)) throw new Error("Invalid storage key");
  const remote = r2();
  if (!remote) throw new Error("R2 storage is not configured");
  await remote.s3.send(
    new PutObjectCommand({
      Bucket: remote.bucket,
      Key: rawKey,
      Body: buf,
      ...(contentType ? { ContentType: contentType } : {}),
    }),
  );
  return `r2:${rawKey}`;
}

async function readFromR2(rawKey: string): Promise<Buffer> {
  const remote = r2();
  if (!remote) throw new Error("R2 storage is not configured");
  const res = await remote.s3.send(new GetObjectCommand({ Bucket: remote.bucket, Key: rawKey }));
  if (!res.Body) throw new Error("Stored file is empty");
  return Buffer.from(await res.Body.transformToByteArray());
}

/** Stores bytes under a random server-generated name. Returns the storage key. Never served directly. */
export async function saveFile(buf: Buffer, extension: string, opts?: { contentType?: string }): Promise<string> {
  const ext = extension.replace(/[^a-z0-9]/gi, "").toLowerCase();
  if (!ext) throw new Error("Invalid file extension");
  const rawKey = `${randomBytes(16).toString("hex")}.${ext}`;

  if (r2()) {
    return uploadToR2(rawKey, buf, opts?.contentType);
  }

  if (process.env.STORAGE_BACKEND === "local") {
    if (process.env.VERCEL) throw new Error("Local file storage is not available on Vercel");
    await mkdir(localRoot(), { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localRoot(), rawKey), buf, { flag: "wx" });
    return `local:${rawKey}`;
  }

  if (buf.length > maxDbBytes()) {
    throw new Error("Document exceeds database storage limit; configure R2_* bucket settings");
  }
  const key = `db:${rawKey}`;
  await db.documentBlob.create({
    data: { key, data: buf, sizeBytes: buf.length },
  });
  return key;
}

export async function readStored(key: string): Promise<Buffer> {
  const parsed = parseStorageKey(key);
  switch (parsed.backend) {
    case "db": {
      const row = await db.documentBlob.findUnique({ where: { key: parsed.storageKey }, select: { data: true } });
      if (!row) throw new Error("Stored file not found");
      return Buffer.from(row.data);
    }
    case "r2":
      return readFromR2(parsed.rawKey);
    case "local":
      return readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localRoot(), parsed.rawKey));
    case "legacy":
      return r2()
        ? readFromR2(parsed.rawKey)
        : readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localRoot(), parsed.rawKey));
  }
}

export async function deleteStored(key: string): Promise<void> {
  const parsed = parseStorageKey(key);
  switch (parsed.backend) {
    case "db":
      await db.documentBlob.deleteMany({ where: { key: parsed.storageKey } });
      return;
    case "r2": {
      const remote = r2();
      if (!remote) throw new Error("R2 storage is not configured");
      await remote.s3.send(new DeleteObjectCommand({ Bucket: remote.bucket, Key: parsed.rawKey }));
      return;
    }
    case "local":
      await unlink(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localRoot(), parsed.rawKey)).catch(
        (e: NodeJS.ErrnoException) => {
          if (e.code !== "ENOENT") throw e;
        },
      );
      return;
    case "legacy": {
      const remote = r2();
      if (remote) {
        await remote.s3.send(new DeleteObjectCommand({ Bucket: remote.bucket, Key: parsed.rawKey }));
      } else {
        await unlink(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ localRoot(), parsed.rawKey)).catch(
          (e: NodeJS.ErrnoException) => {
            if (e.code !== "ENOENT") throw e;
          },
        );
      }
    }
  }
}
