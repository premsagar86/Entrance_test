/** Valid undergraduate academic years supported across signup, import, and filtering. */
export const ACADEMIC_YEARS = [1, 2, 3, 4] as const;
export type AcademicYear = (typeof ACADEMIC_YEARS)[number];
export type YearFilter = AcademicYear | "unassigned";

const ORDINAL_LABELS: Record<AcademicYear, string> = {
  1: "1st Year",
  2: "2nd Year",
  3: "3rd Year",
  4: "4th Year",
};

/** Parse loose year inputs (`1`, `"2nd Year"`, `"3rd"`, `"iv"`) into `1 | 2 | 3 | 4` or `null`. */
export function parseAcademicYear(raw: unknown): AcademicYear | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return raw === 1 || raw === 2 || raw === 3 || raw === 4 ? raw : null;
  }
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  if (/^[1-4]$/.test(s)) return Number(s) as AcademicYear;
  if (/^(1st|first|i)(\s*(yr|year))?$/.test(s)) return 1;
  if (/^(2nd|second|ii)(\s*(yr|year))?$/.test(s)) return 2;
  if (/^(3rd|third|iii)(\s*(yr|year))?$/.test(s)) return 3;
  if (/^(4th|fourth|iv)(\s*(yr|year))?$/.test(s)) return 4;
  return null;
}

/** Parse query-string `year` filter (`"1"`..`"4"` or `"unassigned"`). */
export function parseYearFilter(raw: unknown): YearFilter | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "all") return undefined;
  if (trimmed === "unassigned" || trimmed === "none" || trimmed === "0") return "unassigned";
  return parseAcademicYear(trimmed) ?? undefined;
}

export function formatAcademicYear(year: number | null | undefined): string {
  if (year === 1 || year === 2 || year === 3 || year === 4) return ORDINAL_LABELS[year];
  return "Unassigned";
}
