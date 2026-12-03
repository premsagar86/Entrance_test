import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, handleError, requireStudent } from "@/lib/auth";
import { parseParam } from "@/lib/http";
import { finalizeAttempt, resultsVisible } from "@/lib/attempts";

export const dynamic = "force-dynamic";

/** Idempotent: submitting twice, or after expiry, returns the stored result. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const { userId: studentId } = await requireStudent();
    const attemptId = parseParam(z.string().min(1).max(40), (await params).id);
    const r = await finalizeAttempt(attemptId, "SUBMITTED", {
      studentId,
      decideFromDeadline: true,
      auditAction: "attempt.submit",
    });

    const visible = resultsVisible({ holdResults: r.holdResults ?? false, resultsReleasedAt: r.resultsReleasedAt ?? null });
    return NextResponse.json({
      attemptId: r.attemptId,
      status: r.status,
      resultVisible: visible,
      ...(visible ? { score: r.score, totalMarks: r.totalMarks, correct: r.correct, wrong: r.wrong, unanswered: r.unanswered } : {}),
    });
  } catch (e) {
    return handleError(e);
  }
}
