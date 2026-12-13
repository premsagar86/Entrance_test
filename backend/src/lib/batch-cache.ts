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

const BATCH_CACHE_TTL_MS = 30_000;

let cachedBatches: { items: string[]; expiresAt: number } | null = null;
let inflight: Promise<string[]> | null = null;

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
 * Returns preset + registered student batch names cached in RAM so 1,000 simultaneous /signup visits
 * never hammer Postgres with repeated GROUP BY queries.
 */
export async function getPublicBatches(): Promise<string[]> {
  const now = Date.now();
  if (cachedBatches && now < cachedBatches.expiresAt) {
    return cachedBatches.items;
  }
  if (!inflight) {
    inflight = db.student
      .groupBy({
        by: ["batch"],
        where: { batch: { not: null } },
        orderBy: { batch: "asc" },
      })
      .then((groups) => {
        const items = mergePresetBatches(groups.map((g) => g.batch ?? ""));
        cachedBatches = { items, expiresAt: Date.now() + BATCH_CACHE_TTL_MS };
        return items;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function noteBatchCached(batch: string) {
  if (!cachedBatches) return;
  const trimmed = batch.trim();
  if (!trimmed || cachedBatches.items.includes(trimmed)) return;
  cachedBatches.items = mergePresetBatches([...cachedBatches.items, trimmed]);
}

export function invalidateBatchesCache() {
  cachedBatches = null;
}
