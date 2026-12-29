import { z } from "zod";
import { parseCsv } from "./csv.js";
import { MISSING_DOB_HASH, hashDob, parseImportDob } from "./crypto.js";
import { parseAcademicYear, type AcademicYear } from "./year.js";

export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 2000;

const rowSchema = z.object({
  email: z.email().max(254).optional(),
  name: z.string().min(1).max(120),
  rollNo: z.string().min(1).max(40),
  batch: z.string().min(1).max(60),
});

export interface ParsedStudentRow {
  email: string | null;
  name: string;
  rollNo: string;
  year: AcademicYear | null;
  batch: string;
  dobHash: string;
}

export interface ImportParseResult {
  valid: ParsedStudentRow[];
  errors: { row: number; error: string }[];
}

const ALIASES = {
  name: ["name", "fullname", "studentname"],
  rollNo: ["rollno", "rollnumber", "roll", "regno", "registrationnumber"],
  dob: ["dob", "dateofbirth", "birthdate"],
  batch: ["section", "batch", "group", "class", "sec"],
  year: ["year", "academicyear", "yr", "studyyear"],
  email: ["email", "emailaddress", "mail"],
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
    name: col(ALIASES.name),
    rollNo: col(ALIASES.rollNo),
    dob: col(ALIASES.dob),
    batch: col(ALIASES.batch),
    year: col(ALIASES.year),
    email: col(ALIASES.email),
  };

  if (idx.name < 0) throw new Error("Missing column: name");
  if (idx.rollNo < 0) throw new Error("Missing column: roll no");
  if (idx.dob < 0) throw new Error("Missing column: dob");
  if (idx.batch < 0) throw new Error("Missing column: section");

  const seen = new Set<string>();
  const seenRoll = new Set<string>();
  const valid: ParsedStudentRow[] = [];
  const errors: { row: number; error: string }[] = [];

  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const cell = (c: number) => (c >= 0 ? (r[c] ?? "").trim() : "");
    const rawEmail = cell(idx.email).toLowerCase();
    const parsed = rowSchema.safeParse({
      ...(rawEmail ? { email: rawEmail } : {}),
      name: cell(idx.name),
      rollNo: cell(idx.rollNo),
      batch: cell(idx.batch),
    });
    if (!parsed.success) return errors.push({ row: line, error: "Invalid name, roll no, section, or email" });

    const rawDob = cell(idx.dob);
    const dob = parseImportDob(rawDob);
    if (!dob) return errors.push({ row: line, error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" });
    const dobHash = hashDob(dob, pepper);

    const rawYear = cell(idx.year);
    let year: AcademicYear | null = null;
    if (rawYear) {
      year = parseAcademicYear(rawYear);
      if (!year) return errors.push({ row: line, error: "Year must be 1, 2, 3, or 4" });
    }

    const { email } = parsed.data;
    // Student details are stored in capitals; email stays lowercase.
    const name = parsed.data.name.toUpperCase();
    const rollNo = parsed.data.rollNo.toUpperCase();
    const batch = parsed.data.batch.toUpperCase();
    if (email && seen.has(email)) return errors.push({ row: line, error: "Duplicate email in file" });
    if (seenRoll.has(rollNo.toLowerCase())) return errors.push({ row: line, error: "Duplicate roll no in file" });
    if (email) seen.add(email);
    seenRoll.add(rollNo.toLowerCase());
    valid.push({ email: email ?? null, name, rollNo, year, batch, dobHash });
  });

  return { valid, errors };
}
