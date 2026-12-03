import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, handleError, requireStudent } from "@/lib/auth";
import { parseJson, parseParam } from "@/lib/http";
import { Prisma } from "@prisma/client";
import { envInt } from "@/lib/env";
import { memHit } from "@/lib/mem-limit";
import { GRACE_MS, finalizeAttempt } from "@/lib/attempts";
import { loadAttemptLite } from "@/lib/student-access";
import { getOptionCounts } from "@/lib/question-cache";

export const dynamic = "force-dynamic";

const AUTOSAVE_RATE_LIMIT = envInt("AUTOSAVE_RATE_LIMIT", 120, 10);

const schema = z.strictObject({
  answers: z
    .array(z.strictObject({ questionId: z.string().min(1).max(40), selectedOption: z.number().int().min(0).max(5).nullable() }))
    .min(1)
    .max(500),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId: studentId } = await requireStudent();
    const attemptId = parseParam(z.string().min(1).max(40), (await params).id);
    const body = await parseJson(req, schema, 128 * 1024);

    if (!memHit(`autosave:${studentId}`, AUTOSAVE_RATE_LIMIT, 60_000)) throw new HttpError(429, "Saving too quickly");

    const attempt = await loadAttemptLite(attemptId, studentId);
    if (attempt.status !== "IN_PROGRESS") {
      return NextResponse.json({ error: "This attempt is already finished.", expired: true }, { status: 409 });
    }
    // Past the deadline (plus a small grace for slow networks): finish it and refuse the write.
    if (Date.now() > attempt.expiresAt.getTime() + GRACE_MS) {
      await finalizeAttempt(attempt.id, "EXPIRED");
      return NextResponse.json({ error: "Time is up. Your answers were submitted.", expired: true }, { status: 409 });
    }

    // Only accept real questions of this test, with an option index that exists.
    const optionCount = await getOptionCounts(attempt.testId);
    for (const a of body.answers) {
      const n = optionCount.get(a.questionId);
      if (n === undefined) throw new HttpError(400, "Unknown question");
      if (a.selectedOption !== null && a.selectedOption >= n) throw new HttpError(400, "Invalid option");
    }
    // Last write wins per question within one batch.
    const latest = new Map(body.answers.map((a) => [a.questionId, a.selectedOption] as const));

    // One statement for the whole batch (insert, or update when the answer already exists).
    const rows = Array.from(latest, ([questionId, selectedOption]) => Prisma.sql`(${attemptId}::text, ${questionId}::text, ${selectedOption}::int, now())`);
    // The EXISTS guard stops a late autosave from landing after the attempt was submitted/scored.
    await db.$executeRaw`
      INSERT INTO answers (attempt_id, question_id, selected_option, answered_at)
      SELECT v.a, v.q, v.s, v.t
      FROM (VALUES ${Prisma.join(rows)}) AS v(a, q, s, t)
      WHERE EXISTS (SELECT 1 FROM attempts WHERE id = ${attemptId} AND status = 'IN_PROGRESS')
      ON CONFLICT (attempt_id, question_id)
      DO UPDATE SET selected_option = EXCLUDED.selected_option, answered_at = now()`;
    return NextResponse.json({ ok: true, saved: latest.size, serverNow: Date.now() });
  } catch (e) {
    return handleError(e);
  }
}
