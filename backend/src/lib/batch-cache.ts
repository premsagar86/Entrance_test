import { db } from "./db.js";

export const PRESET_BATCHES = [
  "CSE-A",
  "CSE-B1",
  "CSE-B2",
  "CSE-B3",
  "CSE-C1",
  "CSE-C2",
  "CSE-C3",
  "CSE-D1",
  "CSE-D2",
  "CSE-E1",
  "CSE-E2",
  "CSE-F1",
  "CSE-F2",
] as const;

export interface PublicCollege {
  id: string;
  college: string;
  inviteCode: string;
  adminName: string;
}

const CACHE_TTL_MS = 30_000;

const batchCaches = new Map<string, { items: string[]; expiresAt: number }>();
const inflightBatches = new Map<string, Promise<string[]>>();

let collegesCache: { items: PublicCollege[]; expiresAt: number } | null = null;
let inflightColleges: Promise<PublicCollege[]> | null = null;

/** Merges preset institute batches (in canonical order) with any extra batches found in DB. */
export function mergePresetBatches(dbBatches: string[]): string[] {
  const seen = new Set<string>(PRESET_BATCHES);
  const extras = dbBatches
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !seen.has(b))
    .sort((a, b) => a.localeCompare(b));
  return [...PRESET_BATCHES, ...Array.from(new Set(extras))];
}

/**
 * Returns active colleges / admins cached in RAM for 30s so 1,000 concurrent /signup visits
 * never hammer Postgres.
 */
export async function getPublicColleges(): Promise<PublicCollege[]> {
  const now = Date.now();
  if (collegesCache && now < collegesCache.expiresAt) {
    return collegesCache.items;
  }
  if (!inflightColleges) {
    inflightColleges = db.admin
      .findMany({
        where: { role: "ADMIN", isActive: true },
        orderBy: [{ college: "asc" }, { createdAt: "asc" }],
        select: { id: true, college: true, inviteCode: true, name: true },
      })
      .then((rows) => {
        const items = rows.map((r) => ({ id: r.id, college: r.college, inviteCode: r.inviteCode, adminName: r.name }));
        collegesCache = { items, expiresAt: Date.now() + CACHE_TTL_MS };
        return items;
      })
      .finally(() => {
        inflightColleges = null;
      });
  }
  return inflightColleges;
}

export function invalidateCollegesCache() {
  collegesCache = null;
}

/**
 * Returns preset + registered student batch names for a specific Admin/College cached in RAM.
 */
export async function getPublicBatches(adminId?: string): Promise<string[]> {
  if (!adminId) return [...PRESET_BATCHES];
  const now = Date.now();
  const hit = batchCaches.get(adminId);
  if (hit && now < hit.expiresAt) {
    return hit.items;
  }
  let p = inflightBatches.get(adminId);
  if (!p) {
    p = db.student
      .groupBy({
        by: ["batch"],
        where: { adminId, batch: { not: null } },
        orderBy: { batch: "asc" },
      })
      .then((groups) => {
        const items = mergePresetBatches(groups.map((g) => g.batch ?? ""));
        batchCaches.set(adminId, { items, expiresAt: Date.now() + CACHE_TTL_MS });
        return items;
      })
      .finally(() => {
        inflightBatches.delete(adminId);
      });
    inflightBatches.set(adminId, p);
  }
  return p;
}

export function noteBatchCached(adminId: string, batch: string) {
  const hit = batchCaches.get(adminId);
  if (!hit) return;
  const trimmed = batch.trim();
  if (!trimmed || hit.items.includes(trimmed)) return;
  hit.items = mergePresetBatches([...hit.items, trimmed]);
}

export function invalidateBatchesCache(adminId?: string) {
  if (adminId) batchCaches.delete(adminId);
  else batchCaches.clear();
}
