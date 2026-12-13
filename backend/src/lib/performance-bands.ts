export type PerformanceBand = "all" | "lt40" | "40to75" | "gt75" | "100" | "none";

export interface BandMeta {
  key: PerformanceBand;
  label: string;
  shortLabel: string;
  description: string;
}

export const PERFORMANCE_BANDS: readonly BandMeta[] = [
  { key: "all", label: "All", shortLabel: "All", description: "All matched students" },
  { key: "lt40", label: "Below 40%", shortLabel: "< 40%", description: "0% to 39.9%" },
  { key: "40to75", label: "40% – 75%", shortLabel: "40–75%", description: "40.0% to 75.0%" },
  { key: "gt75", label: "Above 75%", shortLabel: "> 75%", description: "75.1% to 100%" },
  { key: "100", label: "100%", shortLabel: "100%", description: "Exact 100% score" },
  { key: "none", label: "No tests yet", shortLabel: "None", description: "No completed tests" },
] as const;

export function matchesPerformanceBand(
  pct: number | null | undefined,
  band: PerformanceBand,
): boolean {
  if (band === "all") return true;
  if (band === "none") return pct === null || pct === undefined;
  if (pct === null || pct === undefined) return false;
  if (band === "lt40") return pct < 40;
  if (band === "40to75") return pct >= 40 && pct <= 75;
  if (band === "gt75") return pct > 75;
  if (band === "100") return pct >= 100;
  return true;
}

export function normalizePerformanceBand(raw: unknown): PerformanceBand {
  if (raw === "lt40" || raw === "40to75" || raw === "gt75" || raw === "100" || raw === "none") {
    return raw;
  }
  return "all";
}
