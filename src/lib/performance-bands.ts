export type PerformanceBand = "all" | "lt40" | "40to75" | "gt75" | "100" | "none";

export interface BandMeta {
  key: PerformanceBand;
  label: string;
  description: string;
}

export const PERFORMANCE_BANDS: readonly BandMeta[] = [
  { key: "all", label: "All", description: "All matched students" },
  { key: "lt40", label: "Below 40%", description: "0% to 39.9%" },
  { key: "40to75", label: "40% – 75%", description: "40.0% to 75.0%" },
  { key: "gt75", label: "Above 75%", description: "75.1% to 100%" },
  { key: "100", label: "100%", description: "Exact 100% score" },
  { key: "none", label: "No tests yet", description: "No completed tests" },
] as const;

export const TEST_RESULT_BANDS: readonly BandMeta[] = PERFORMANCE_BANDS.filter((b) => b.key !== "none");

export function matchesPerformanceBand(pct: number | null | undefined, band: PerformanceBand): boolean {
  if (band === "all") return true;
  if (band === "none") return pct === null || pct === undefined;
  if (pct === null || pct === undefined) return false;
  if (band === "lt40") return pct < 40;
  if (band === "40to75") return pct >= 40 && pct <= 75;
  if (band === "gt75") return pct > 75;
  if (band === "100") return pct >= 100;
  return true;
}

export function bandBadgeTone(pct: number | null | undefined): "green" | "blue" | "amber" | "red" | "gray" {
  if (pct === null || pct === undefined) return "gray";
  if (pct >= 100) return "green";
  if (pct > 75) return "blue";
  if (pct >= 40) return "amber";
  return "red";
}

export function bandBarClass(pct: number | null | undefined): string {
  if (pct === null || pct === undefined) return "bg-slate-200";
  if (pct >= 75) return "bg-emerald-500";
  if (pct >= 40) return "bg-amber-500";
  return "bg-red-500";
}
