import { db } from "./db.js";

/** Ids of students (other than `exceptId`) whose roll number matches, ignoring letter case. */
export async function findIdsByRollNo(rollNo: string, exceptId = ""): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM students WHERE upper(roll_no) = ${rollNo.toUpperCase()} AND id <> ${exceptId} LIMIT 2`;
  return rows.map((r) => r.id);
}

/** Which of these capitalised roll numbers are already registered, in any letter case. */
export async function findTakenRollNos(rollNos: string[]): Promise<Set<string>> {
  if (rollNos.length === 0) return new Set();
  const rows = await db.$queryRaw<{ rollNo: string }[]>`
    SELECT upper(roll_no) AS "rollNo" FROM students WHERE upper(roll_no) = ANY(${rollNos})`;
  return new Set(rows.map((r) => r.rollNo));
}
