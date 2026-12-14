import type { Prisma } from "@prisma/client";
import { db } from "./db.js";
import { clearOptionCountsCache } from "./question-cache.js";

type Tx = Prisma.TransactionClient;

/** Recomputes `test.totalMarks` from its current questions inside a transaction. */
export async function syncTestTotalMarks(tx: Tx, testId: string): Promise<number> {
  const agg = await tx.question.aggregate({ where: { testId }, _sum: { marks: true } });
  const totalMarks = agg._sum.marks ?? 0;
  await tx.test.update({ where: { id: testId }, data: { totalMarks } });
  return totalMarks;
}

/**
 * Deletes a test along with all attempts, saved answers, events, questions, and assignments.
 * Returns false if the test did not exist.
 */
export async function deleteTestCascade(testId: string, adminId?: string): Promise<boolean> {
  const deleted = await db.$transaction(async (tx) => {
    const exists = await tx.test.findFirst({
      where: { id: testId, ...(adminId ? { adminId } : {}) },
      select: { id: true },
    });
    if (!exists) return false;
    await tx.attempt.deleteMany({ where: { testId } });
    await tx.test.delete({ where: { id: testId } });
    return true;
  });
  if (deleted) clearOptionCountsCache();
  return deleted;
}
