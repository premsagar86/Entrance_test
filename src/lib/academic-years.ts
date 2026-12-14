export const ACADEMIC_YEARS = [
  { value: "1", num: 1, label: "1st Year", shortLabel: "1st Yr" },
  { value: "2", num: 2, label: "2nd Year", shortLabel: "2nd Yr" },
  { value: "3", num: 3, label: "3rd Year", shortLabel: "3rd Yr" },
  { value: "4", num: 4, label: "4th Year", shortLabel: "4th Yr" },
] as const;

export type AcademicYearNum = 1 | 2 | 3 | 4;
export type YearFilterValue = "" | "1" | "2" | "3" | "4" | "unassigned";

export const UNASSIGNED_SECTION_VALUE = "__none__";

export function formatYearLabel(year: number | null | undefined, short = false): string {
  const match = ACADEMIC_YEARS.find((y) => y.num === year);
  if (!match) return "Unassigned";
  return short ? match.shortLabel : match.label;
}

export function formatSectionLabel(batch: string | null | undefined): string {
  if (!batch || batch === UNASSIGNED_SECTION_VALUE) return "No section assigned";
  return batch;
}

export function parseNumericYear(yearFilter: YearFilterValue): AcademicYearNum | null {
  if (yearFilter === "1" || yearFilter === "2" || yearFilter === "3" || yearFilter === "4") {
    return Number(yearFilter) as AcademicYearNum;
  }
  return null;
}
