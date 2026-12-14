import { db } from "./db.js";
import { HttpError } from "./auth.js";

/**
 * Strict per-admin tenant guards. Always return 404 (not 403) when a record does not exist
 * or belongs to another admin so resource IDs cannot be probed across colleges.
 */
export async function requireOwnedStudent(studentId: string, adminId: string) {
  const s = await db.student.findFirst({
    where: { id: studentId, adminId },
    select: { id: true, rollNo: true, dobHash: true, passwordHash: true, adminId: true },
  });
  if (!s) throw new HttpError(404, "Not found");
  return s;
}

export async function requireOwnedTest(testId: string, adminId: string) {
  const t = await db.test.findFirst({
    where: { id: testId, adminId },
    select: { id: true, status: true, startAt: true, endAt: true, adminId: true },
  });
  if (!t) throw new HttpError(404, "Not found");
  return t;
}

export async function requireOwnedDocument(docId: string, adminId: string) {
  const d = await db.document.findFirst({
    where: { id: docId, uploadedBy: adminId },
    select: { id: true, path: true, uploadedBy: true },
  });
  if (!d) throw new HttpError(404, "Not found");
  return d;
}

export async function requireOwnedQuestion(questionId: string, adminId: string) {
  const q = await db.question.findFirst({
    where: { id: questionId, test: { adminId } },
    select: { id: true, testId: true, options: true, correctOption: true },
  });
  if (!q) throw new HttpError(404, "Not found");
  return q;
}

export async function requireOwnedAttempt(attemptId: string, adminId: string) {
  const a = await db.attempt.findFirst({
    where: { id: attemptId, test: { adminId } },
    select: { id: true, testId: true, studentId: true, status: true, score: true },
  });
  if (!a) throw new HttpError(404, "Not found");
  return a;
}
