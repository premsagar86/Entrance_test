import { z } from "zod";
import { parseCsv } from "./csv.js";
import { MISSING_DOB_HASH, hashDob, parseImportDob } from "./crypto.js";
import { parseAcademicYear, type AcademicYear } from "./year.js";

export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 2000;

const rowSchema = z.object({
  email: z.email().max(254),
  name: z.string().min(1).max(120),
  rollNo: z.string().max(40).optional(),
  batch: z.string().max(60).optional(),
});

export interface ParsedStudentRow {
  email: string;
  name: string;
  rollNo: string | null;
  year: AcademicYear | null;
  batch: string | null;
  dobHash: string;
}

export interface ImportParseResult {
  valid: ParsedStudentRow[];
  errors: { row: number; error: string }[];
}

const ALIASES = {
  email: ["email", "emailaddress", "mail"],
  name: ["name", "fullname", "studentname"],
  dob: ["dob", "dateofbirth", "birthdate"],
  rollNo: ["rollno", "rollnumber", "roll", "regno", "registrationnumber"],
  year: ["year", "academicyear", "yr", "studyyear"],
  batch: ["batch", "group", "section", "class"],
} as const;

export function parseStudentImportCsv(text: string, pepper: string): ImportParseResult {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("CSV has no data rows");
  if (rows.length - 1 > MAX_IMPORT_ROWS) throw new Error(`Max ${MAX_IMPORT_ROWS} rows`);

  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_-]/g, ""));
  const col = (aliases: readonly string[]) => {
    for (const a of aliases) {
      const idx = header.indexOf(a);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idx = {
    email: col(ALIASES.email),
    name: col(ALIASES.name),
    dob: col(ALIASES.dob),
    rollNo: col(ALIASES.rollNo),
    year: col(ALIASES.year),
    batch: col(ALIASES.batch),
  };

  if (idx.email < 0) throw new Error("Missing column: email");
  if (idx.name < 0) throw new Error("Missing column: name");
  if (idx.dob < 0 && idx.rollNo < 0) throw new Error("Missing column: dob or rollNo");

  const seen = new Set<string>();
  const seenRoll = new Set<string>();
  const valid: ParsedStudentRow[] = [];
  const errors: { row: number; error: string }[] = [];

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const cell = (c: number) => (c >= 0 ? (r[c] ?? "").trim() : "");
    const parsed = rowSchema.safeParse({
      email: cell(idx.email).toLowerCase(),
      name: cell(idx.name),
      rollNo: cell(idx.rollNo) || undefined,
      batch: cell(idx.batch) || undefined,
    });
    if (!parsed.success) return errors.push({ row: line, error: "Invalid email/name/field" });

    const rawDob = cell(idx.dob);
    let dobHash = MISSING_DOB_HASH;
    if (rawDob) {
      const dob = parseImportDob(rawDob);
      if (!dob) return errors.push({ row: line, error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" });
      dobHash = hashDob(dob, pepper);
    } else if (!parsed.data.rollNo) {
      return errors.push({ row: line, error: "Provide DOB or roll number" });
    }

    const rawYear = cell(idx.year);
    let year: AcademicYear | null = null;
    if (rawYear) {
      year = parseAcademicYear(rawYear);
      if (!year) return errors.push({ row: line, error: "Year must be 1, 2, 3, or 4" });
    }

    const { email, name, rollNo, batch } = parsed.data;
    if (seen.has(email)) return errors.push({ row: line, error: "Duplicate email in file" });
    if (rollNo && seenRoll.has(rollNo.toLowerCase())) return errors.push({ row: line, error: "Duplicate roll no in file" });
    seen.add(email);
    if (rollNo) seenRoll.add(rollNo.toLowerCase());
    valid.push({ email, name, rollNo: rollNo ?? null, year, batch: batch ?? null, dobHash });
  });

  return { valid, errors };
}
