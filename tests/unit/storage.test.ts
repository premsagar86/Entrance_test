import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const blobs = new Map<string, { data: Buffer; sizeBytes: number }>();
  const r2Objects = new Map<string, Buffer>();
  const docs: { id: string; path: string; mime: string }[] = [];

  return {
    blobs,
    r2Objects,
    docs,
    s3Send: vi.fn(async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const name = cmd.constructor.name;
      if (name === "PutObjectCommand") {
        r2Objects.set(cmd.input.Key as string, Buffer.from(cmd.input.Body as Buffer));
        return {};
      }
      if (name === "GetObjectCommand") {
        const b = r2Objects.get(cmd.input.Key as string);
        if (!b) throw new Error("NoSuchKey");
        return { Body: { transformToByteArray: async () => new Uint8Array(b) } };
      }
      if (name === "DeleteObjectCommand") {
        r2Objects.delete(cmd.input.Key as string);
        return {};
      }
      throw new Error(`Unexpected S3 command ${name}`);
    }),
    blobCreate: vi.fn(async ({ data }: { data: { key: string; data: Buffer; sizeBytes: number } }) => {
      blobs.set(data.key, { data: Buffer.from(data.data), sizeBytes: data.sizeBytes });
      return data;
    }),
    blobFindUnique: vi.fn(async ({ where }: { where: { key: string } }) => blobs.get(where.key) ?? null),
    blobDeleteMany: vi.fn(async ({ where }: { where: { key: string } }) => {
      const existed = blobs.delete(where.key);
      return { count: existed ? 1 : 0 };
    }),
    docFindMany: vi.fn(async ({ cursor }: { cursor?: { id: string } }) => {
      const start = cursor ? docs.findIndex((d) => d.id === cursor.id) + 1 : 0;
      return docs.slice(start).filter((d) => d.path.startsWith("db:"));
    }),
    docUpdate: vi.fn(async ({ where, data }: { where: { id: string }; data: { path: string } }) => {
      const d = docs.find((x) => x.id === where.id);
      if (d) d.path = data.path;
      return d;
    }),
    transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
});

vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send = mocks.s3Send;
  }
  class PutObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }
  class GetObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }
  class DeleteObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }
  return { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand };
});

vi.mock("@/lib/db", () => ({
  db: {
    documentBlob: {
      create: mocks.blobCreate,
      findUnique: mocks.blobFindUnique,
      deleteMany: mocks.blobDeleteMany,
    },
    document: {
      findMany: mocks.docFindMany,
      update: mocks.docUpdate,
    },
    $transaction: mocks.transaction,
  },
}));

import { deleteStored, parseStorageKey, readStored, saveFile } from "@/lib/storage";
import { migrateDocumentsToR2 } from "@/lib/storage-migration";

const ENV_KEYS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY", "R2_SECRET_KEY", "R2_BUCKET", "STORAGE_BACKEND", "STORAGE_DB_MAX_BYTES", "VERCEL"] as const;
const savedEnv: Record<string, string | undefined> = {};

function clearR2Env() {
  delete process.env.R2_ACCOUNT_ID;
  delete process.env.R2_ACCESS_KEY;
  delete process.env.R2_SECRET_KEY;
  delete process.env.R2_BUCKET;
}

function setR2Env() {
  process.env.R2_ACCOUNT_ID = "acc";
  process.env.R2_ACCESS_KEY = "ak";
  process.env.R2_SECRET_KEY = "sk";
  process.env.R2_BUCKET = "bucket";
}

describe("storage", () => {
  beforeEach(() => {
    for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
    clearR2Env();
    delete process.env.STORAGE_BACKEND;
    delete process.env.STORAGE_DB_MAX_BYTES;
    delete process.env.VERCEL;
    mocks.blobs.clear();
    mocks.r2Objects.clear();
    mocks.docs.length = 0;
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  it("parses db:, r2:, local: and legacy bare keys and rejects invalid ones", () => {
    const raw = "a".repeat(32) + ".pdf";
    expect(parseStorageKey(`db:${raw}`)).toEqual({ backend: "db", rawKey: raw, storageKey: `db:${raw}` });
    expect(parseStorageKey(`r2:${raw}`)).toEqual({ backend: "r2", rawKey: raw, storageKey: `r2:${raw}` });
    expect(parseStorageKey(`local:${raw}`)).toEqual({ backend: "local", rawKey: raw, storageKey: `local:${raw}` });
    expect(parseStorageKey(raw)).toEqual({ backend: "legacy", rawKey: raw, storageKey: raw });
    expect(() => parseStorageKey("../etc/passwd")).toThrow("Invalid storage key");
    expect(() => parseStorageKey(`s3:${raw}`)).toThrow("Invalid storage key");
  });

  it("stores and reads small documents in PostgreSQL when R2 is not configured (even on Vercel)", async () => {
    process.env.VERCEL = "1";
    const buf = Buffer.from("question 1");
    const key = await saveFile(buf, "txt", { contentType: "text/plain" });

    expect(key).toMatch(/^db:[a-f0-9]{32}\.txt$/);
    expect(mocks.blobCreate).toHaveBeenCalledTimes(1);
    expect(mocks.s3Send).not.toHaveBeenCalled();

    const loaded = await readStored(key);
    expect(loaded.equals(buf)).toBe(true);

    await deleteStored(key);
    await expect(readStored(key)).rejects.toThrow("Stored file not found");
  });

  it("enforces STORAGE_DB_MAX_BYTES when storing in PostgreSQL", async () => {
    process.env.STORAGE_DB_MAX_BYTES = "5";
    await expect(saveFile(Buffer.from("123456"), "txt")).rejects.toThrow("Document exceeds database storage limit");
  });

  it("stores new files in R2 once configured while still reading existing db: blobs", async () => {
    const dbBuf = Buffer.from("stored before R2");
    const dbKey = await saveFile(dbBuf, "docx");

    setR2Env();
    const r2Buf = Buffer.from("stored after R2");
    const r2Key = await saveFile(r2Buf, "pdf", { contentType: "application/pdf" });

    expect(r2Key).toMatch(/^r2:[a-f0-9]{32}\.pdf$/);
    expect((await readStored(dbKey)).equals(dbBuf)).toBe(true);
    expect((await readStored(r2Key)).equals(r2Buf)).toBe(true);
  });

  it("migrates db: documents to R2 and removes migrated document_blobs rows", async () => {
    const k1 = await saveFile(Buffer.from("doc-one"), "txt");
    const k2 = await saveFile(Buffer.from("doc-two"), "pdf");
    mocks.docs.push({ id: "d1", path: k1, mime: "text/plain" }, { id: "d2", path: k2, mime: "application/pdf" });

    setR2Env();
    const dry = await migrateDocumentsToR2({ dryRun: true });
    expect(dry).toEqual({ scanned: 2, migrated: 2, bytesMigrated: 14, failed: 0, dryRun: true });
    expect(mocks.blobs.size).toBe(2);

    const res = await migrateDocumentsToR2();
    expect(res).toEqual({ scanned: 2, migrated: 2, bytesMigrated: 14, failed: 0, dryRun: false });
    expect(mocks.blobs.size).toBe(0);
    expect(mocks.docs.map((d) => d.path)).toEqual([k1.replace(/^db:/, "r2:"), k2.replace(/^db:/, "r2:")]);
    expect((await readStored(mocks.docs[0].path)).toString()).toBe("doc-one");
  });
});
