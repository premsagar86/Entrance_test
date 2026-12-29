/**
 * Checks the year and section a student picks at sign-in. A section is the department and
 * section together, e.g. "CSE-C3". Year is optional on student records, so a record without
 * one accepts any year.
 */
export function matchesClass(student: { year: number | null; batch: string | null }, year: number, section: string): boolean {
  const clean = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (student.year !== null && student.year !== year) return false;
  return !!student.batch && clean(student.batch) !== "" && clean(student.batch) === clean(section);
}
