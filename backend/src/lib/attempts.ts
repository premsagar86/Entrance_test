import { randomUUID } from "node:crypto";
import type { AttemptStatus } from "@prisma/client";
import { db } from "./db.js";
import { HttpError } from "./auth.js";
import { envInt } from "./env.js";

export const GRACE_MS = envInt("ATTEMPT_GRACE_MS", 5_000, 0);

export interface FinalResult {
  attemptId: string;
  testId: string;
  status: AttemptStatus;
  score: number;
  totalMarks: number;
  correct: number;
  wrong: number;
  unanswered: number;
  submittedAt: Date;
  terminationReason: string | null;
  holdResults?: boolean;
  resultsReleasedAt?: Date | null;
}

export interface FinalizeOptions {
  /** When set, verifies attempt.studentId matches (returning 404 otherwise) in the same query. */
  studentId?: string;
  /** Derive SUBMITTED vs EXPIRED from expires_at + GRACE_MS inside the lock. */
  decideFromDeadline?: boolean;
  /** Record an audit_log entry in the same statement when transitioning from IN_PROGRESS. */
  auditAction?: string;
  /** Reason stored when finalized (e.g. USER_SUBMIT, EXPIRED, MAX_TAB_VIOLATIONS). */
  terminationReason?: string;
}

/**
 * Locks the attempt row, scores it and marks it finished in a single atomic SQL statement (1 DB
 * round-trip, no interactive transaction held across Node ticks). Idempotent: already-finished
 * attempts return the stored result unchanged without rewriting rows.
 */
export async function finalizeAttempt(
  attemptId: string,
  finalStatus: "SUBMITTED" | "EXPIRED",
  opts: FinalizeOptions = {},
): Promise<FinalResult> {
  const now = new Date();
  const graceCutoff = new Date(now.getTime() - GRACE_MS);
  const auditId = randomUUID();
  const studentFilter = opts.studentId ?? null;
  const auditAction = opts.auditAction ?? null;
  const decideFromDeadline = opts.decideFromDeadline ?? false;
  const reasonArg = opts.terminationReason ?? (finalStatus === "EXPIRED" ? "EXPIRED" : "USER_SUBMIT");

  const rows = await db.$queryRaw<
    Array<{
      attemptId: string;
      testId: string;
      status: AttemptStatus;
      score: number;
      totalMarks: number;
      correct: number;
      wrong: number;
      unanswered: number;
      submittedAt: Date;
      terminationReason: string | null;
      holdResults: boolean;
      resultsReleasedAt: Date | null;
    }>
  >`
    WITH locked AS MATERIALIZED (
      SELECT
        a.id,
        a.test_id,
        a.student_id,
        a.status::text AS status,
        a.score,
        a.submitted_at,
        a.expires_at,
        a.termination_reason,
        t.negative_marking,
        t.hold_results,
        t.results_released_at,
        CASE
          WHEN a.status <> 'IN_PROGRESS' THEN a.status::text
          WHEN ${decideFromDeadline} THEN
            CASE WHEN a.expires_at < ${graceCutoff} THEN 'EXPIRED' ELSE 'SUBMITTED' END
          ELSE ${finalStatus}::text
        END AS target_status,
        CASE
          WHEN a.status <> 'IN_PROGRESS' THEN a.termination_reason
          WHEN ${decideFromDeadline} AND a.expires_at < ${graceCutoff} THEN 'EXPIRED'
          ELSE ${reasonArg}::text
        END AS target_reason
      FROM attempts a
      JOIN tests t ON t.id = a.test_id
      WHERE a.id = ${attemptId}
        AND (${studentFilter}::text IS NULL OR a.student_id = ${studentFilter}::text)
      FOR UPDATE OF a
    ),
    q_scores AS MATERIALIZED (
      SELECT
        q.id AS question_id,
        q.marks,
        CASE
          WHEN ans.selected_option IS NULL THEN NULL
          WHEN q.correct_option IS NOT NULL AND ans.selected_option = q.correct_option THEN true
          ELSE false
        END AS outcome,
        CASE
          WHEN ans.selected_option IS NULL THEN 0::double precision
          WHEN q.correct_option IS NOT NULL AND ans.selected_option = q.correct_option THEN q.marks::double precision
          ELSE -(l.negative_marking * q.marks)::double precision
        END AS points
      FROM locked l
      JOIN questions q ON q.test_id = l.test_id
      LEFT JOIN answers ans ON ans.attempt_id = l.id AND ans.question_id = q.id
    ),
    summary AS MATERIALIZED (
      SELECT
        COALESCE(SUM(marks), 0)::int AS total_marks,
        COUNT(*) FILTER (WHERE outcome IS TRUE)::int AS correct,
        COUNT(*) FILTER (WHERE outcome IS FALSE)::int AS wrong,
        COUNT(*) FILTER (WHERE outcome IS NULL)::int AS unanswered,
        GREATEST(0, ROUND(ROUND(COALESCE(SUM(points), 0)::numeric, 2)))::int AS final_score
      FROM q_scores
    ),
    upd_answers AS (
      UPDATE answers ans
      SET is_correct = qs.outcome
      FROM locked l, q_scores qs
      WHERE l.status = 'IN_PROGRESS'
        AND ans.attempt_id = l.id
        AND ans.question_id = qs.question_id
        AND qs.outcome IS NOT NULL
    ),
    upd_attempt AS (
      UPDATE attempts a
      SET
        status = l.target_status::"AttemptStatus",
        score = s.final_score,
        submitted_at = ${now},
        termination_reason = l.target_reason
      FROM locked l, summary s
      WHERE l.status = 'IN_PROGRESS'
        AND a.id = l.id
    ),
    ins_audit AS (
      INSERT INTO audit_log (id, actor, action, meta, at)
      SELECT
        ${auditId},
        'student:' || l.student_id,
        ${auditAction}::text,
        jsonb_build_object('attemptId', l.id, 'status', l.target_status, 'reason', l.target_reason),
        ${now}
      FROM locked l
      WHERE l.status = 'IN_PROGRESS'
        AND ${auditAction}::text IS NOT NULL
    )
    SELECT
      l.id AS "attemptId",
      l.test_id AS "testId",
      l.target_status AS status,
      COALESCE(CASE WHEN l.status = 'IN_PROGRESS' THEN s.final_score ELSE l.score END, s.final_score)::int AS score,
      s.total_marks AS "totalMarks",
      s.correct,
      s.wrong,
      s.unanswered,
      COALESCE(CASE WHEN l.status = 'IN_PROGRESS' THEN ${now} ELSE l.submitted_at END, ${now}) AS "submittedAt",
      l.target_reason AS "terminationReason",
      l.hold_results AS "holdResults",
      l.results_released_at AS "resultsReleasedAt"
    FROM locked l
    CROSS JOIN summary s
  `;

  const r = rows[0];
  if (!r) throw new HttpError(404, "Not found");
  return r;
}

/** Results are visible once the attempt is finished, unless the admin is holding them. */
export function resultsVisible(test: { holdResults: boolean; resultsReleasedAt: Date | null }): boolean {
  return !test.holdResults || test.resultsReleasedAt !== null;
}
