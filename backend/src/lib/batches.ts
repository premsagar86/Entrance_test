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

/** Merges preset institute batches (in canonical order) with any extra batches found in DB. */
export function mergePresetBatches(dbBatches: string[]): string[] {
  const seen = new Set<string>(PRESET_BATCHES);
  const extras = dbBatches
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && !seen.has(b))
    .sort((a, b) => a.localeCompare(b));
  return [...PRESET_BATCHES, ...Array.from(new Set(extras))];
}
