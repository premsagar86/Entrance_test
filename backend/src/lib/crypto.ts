import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hmac(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

/** Constant-time string comparison (safe for different lengths). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** Normalise a DOB to YYYY-MM-DD, or null if invalid. */
export function normalizeDob(input: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const d = new Date(`${m[0]}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[0]) return null;
  return m[0];
}

/**
 * Normalises CSV import DOB values accepting YYYY-MM-DD, YYYY/MM/DD, DD-MM-YYYY, or DD/MM/YYYY.
 * Returns canonical YYYY-MM-DD or null if invalid.
 */
export function parseImportDob(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const iso = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(s);
  if (iso) return normalizeDob(`${iso[1]}-${iso[2]}-${iso[3]}`);
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (dmy) return normalizeDob(`${dmy[3]}-${dmy[2]}-${dmy[1]}`);
  return null;
}

export const MISSING_DOB_HASH = "none";

export function hashDob(dob: string, pepper: string): string {
  return hmac(`dob:${dob}`, pepper);
}

const SCRYPT_N = 8192;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;
const SCRYPT_MAXMEM = 32 * 1024 * 1024;
const HASH_CONCURRENCY = Math.max(1, Number(process.env.PASSWORD_HASH_CONCURRENCY) || 16);
const HASH_MAX_QUEUE = Math.max(50, Number(process.env.PASSWORD_HASH_MAX_QUEUE) || 2500);

let activeHashes = 0;
const waitQueue: Array<() => void> = [];

export class PasswordQueueOverloadError extends Error {
  constructor() {
    super("Server busy, please retry shortly");
  }
}

function scryptAsync(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, SCRYPT_KEYLEN, { N, r, p, maxmem: SCRYPT_MAXMEM }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function withHashSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeHashes >= HASH_CONCURRENCY) {
    if (waitQueue.length >= HASH_MAX_QUEUE) {
      throw new PasswordQueueOverloadError();
    }
    await new Promise<void>((resolve) => waitQueue.push(resolve));
  }
  activeHashes++;
  try {
    return await fn();
  } finally {
    activeHashes--;
    const next = waitQueue.shift();
    if (next) next();
  }
}

/**
 * Hashes a student password using scrypt with a random 16-byte salt. Bounded in concurrency
 * so 1,000 simultaneous signups/signins never exhaust Node/libuv memory or hold Postgres locks.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await withHashSlot(() => scryptAsync(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P));
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || N < 1024 || N > 65536 || !Number.isInteger(r) || r < 1 || r > 32 || !Number.isInteger(p) || p < 1 || p > 16) {
    return false;
  }
  try {
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    if (salt.length < 8 || expected.length !== SCRYPT_KEYLEN) return false;
    const derived = await withHashSlot(() => scryptAsync(password, salt, N, r, p));
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
