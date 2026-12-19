import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../lib/db.js";
import { envInt } from "../lib/env.js";
import { HttpError, assertSameOrigin, requireStudent } from "../lib/auth.js";
import { parseJson, parseParam, readBodyText, route } from "../lib/http.js";
import { memHit } from "../lib/mem-limit.js";
import { GRACE_MS, finalizeAttempt, resultsVisible } from "../lib/attempts.js";
import { audit } from "../lib/audit.js";
import { getOptionCounts, getStartQuestions } from "../lib/question-cache.js";
import { loadAttemptLite, loadOwnedAttempt, type TestState } from "../lib/student-access.js";
import { MAX_EVENTS_PER_ATTEMPT, MAX_TAB_WARNINGS, eventBatchSchema, isViolationEvent, type EventType } from "../lib/attempt-events.js";
import { scoreAttempt } from "../lib/scoring.js";
import { subscribeStudentStream } from "../lib/live-events.js";

export const studentRouter = Router();

const START_RATE_LIMIT = envInt("START_RATE_LIMIT", 30, 5);
const AUTOSAVE_RATE_LIMIT = envInt("AUTOSAVE_RATE_LIMIT", 120, 10);
const EVENTS_RATE_LIMIT = envInt("EVENTS_RATE_LIMIT", 60, 10);

const idSchema = z.string().min(1).max(40);
const startBodySchema = z.strictObject({ resumeCounted: z.boolean().optional() });
const answersSchema = z.strictObject({
  answers: z
    .array(z.strictObject({ questionId: z.string().min(1).max(40), selectedOption: z.number().int().min(0).max(5).nullable() }))
    .min(1)
    .max(500),
});

async function recordAttemptEvents(
  attemptId: string,
  studentId: string,
  types: EventType[],
  currentCount: number,
): Promise<{ violationCount: number; autoSubmitted: boolean }> {
  const values = Prisma.join(types.map((t) => Prisma.sql`(${t})`));
  await db.$executeRaw`
    INSERT INTO attempt_events (id, attempt_id, type, at)
    SELECT gen_random_uuid()::text, ${attemptId}::text, v.t::text, now()
    FROM (VALUES ${values}) AS v(t)
    LIMIT GREATEST(0, ${MAX_EVENTS_PER_ATTEMPT}::int - (SELECT count(*)::int FROM attempt_events WHERE attempt_id = ${attemptId}::text))`;

  const violationDelta = Math.min(types.filter(isViolationEvent).length, MAX_TAB_WARNINGS + 1);
  let violationCount = currentCount;
  let autoSubmitted = false;

  if (violationDelta > 0) {
    const updated = await db.$queryRaw<Array<{ violationCount: number }>>`
      UPDATE attempts
      SET violation_count = violation_count + ${violationDelta}
      WHERE id = ${attemptId}
        AND student_id = ${studentId}
        AND status = 'IN_PROGRESS'
      RETURNING violation_count AS "violationCount"`;
    if (updated[0]) {
      violationCount = updated[0].violationCount;
    }
    if (violationCount > MAX_TAB_WARNINGS) {
      await finalizeAttempt(attemptId, "SUBMITTED", {
        studentId,
        terminationReason: "MAX_TAB_VIOLATIONS",
        auditAction: "attempt.auto_submit_violations",
      });
      autoSubmitted = true;
    }
  }

  return { violationCount, autoSubmitted };
}

studentRouter.get(
  "/stream",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const me = await db.student.findUnique({ where: { id: studentId }, select: { adminId: true } });
    subscribeStudentStream(studentId, req, res, me?.adminId);
  }),
);

studentRouter.get(
  "/tests",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const now = Date.now();

    const me = await db.student.findUnique({ where: { id: studentId }, select: { adminId: true, year: true, batch: true } });
    if (!me) return res.status(401).json({ error: "Unauthorized" });
    const yearScope = me.year != null ? [{ assignYear: null }, { assignYear: me.year }] : [{ assignYear: null }];
    const tests = await db.test.findMany({
      where: {
        adminId: me.adminId,
        status: "PUBLISHED",
        OR: [
          { assignAll: true, OR: yearScope },
          ...(me.batch ? [{ assignBatches: { has: me.batch }, OR: yearScope }] : []),
          { assignments: { some: { studentId } } },
        ],
      },
      select: {
        id: true,
        title: true,
        durationMin: true,
        totalMarks: true,
        startAt: true,
        endAt: true,
        holdResults: true,
        showAnswers: true,
        explanationUrl: true,
        resultsReleasedAt: true,
        tabSwitchGuard: true,
        _count: { select: { questions: true } },
      },
    });
    const testIds = tests.map((t) => t.id);
    let attempts = testIds.length ? await db.attempt.findMany({ where: { studentId, testId: { in: testIds } } }) : [];

    const stale = attempts.filter((a) => a.status === "IN_PROGRESS" && now > a.expiresAt.getTime() + GRACE_MS);
    if (stale.length) {
      await Promise.all(stale.map((a) => finalizeAttempt(a.id, "EXPIRED")));
      attempts = await db.attempt.findMany({ where: { studentId, testId: { in: testIds } } });
    }
    const byTest = new Map(attempts.map((a) => [a.testId, a]));

    const items = tests.map((test) => {
      const a = byTest.get(test.id);
      let state: TestState;
      if (a) state = a.status === "IN_PROGRESS" ? "in_progress" : a.status === "SUBMITTED" ? "submitted" : "expired";
      else if (test.startAt && test.startAt.getTime() > now) state = "upcoming";
      else if (test.endAt && test.endAt.getTime() <= now) state = "closed";
      else state = "open";

      const finished = state === "submitted" || state === "expired";
      const visible = finished && resultsVisible(test);
      return {
        id: test.id,
        title: test.title,
        durationMin: test.durationMin,
        questionCount: test._count.questions,
        totalMarks: test.totalMarks,
        startAt: test.startAt,
        endAt: test.endAt,
        state,
        attemptId: a?.id ?? null,
        expiresAt: state === "in_progress" ? a?.expiresAt : null,
        violationCount: state === "in_progress" ? a?.violationCount ?? 0 : 0,
        maxWarnings: MAX_TAB_WARNINGS,
        tabSwitchGuard: test.tabSwitchGuard,
        resultVisible: visible,
        showAnswers: visible && test.showAnswers,
        explanationUrl: visible ? test.explanationUrl ?? null : null,
        score: visible ? a?.score ?? null : null,
      };
    });
    items.sort((x, y) => Number(y.state === "in_progress") - Number(x.state === "in_progress") || Number(y.state === "open") - Number(x.state === "open"));
    return res.json({ items, serverNow: now });
  }),
);

studentRouter.post(
  "/tests/:id/start",
  route(async (req, res) => {
    assertSameOrigin(req);
    const { userId: studentId } = await requireStudent(req);
    const testId = parseParam(idSchema, req.params.id);

    let resumeCounted = false;
    const rawBody = readBodyText(req, 1024).trim();
    if (rawBody) {
      let raw: unknown;
      try {
        raw = JSON.parse(rawBody);
      } catch {
        throw new HttpError(400, "Invalid JSON");
      }
      const parsed = startBodySchema.safeParse(raw);
      if (!parsed.success) throw new HttpError(400, "Invalid input");
      resumeCounted = parsed.data.resumeCounted ?? false;
    }

    if (!memHit(`stu:start:${studentId}`, START_RATE_LIMIT, 60_000)) {
      throw new HttpError(429, "Too many requests. Please wait a moment.");
    }

    const me = await db.student.findUnique({ where: { id: studentId }, select: { adminId: true, year: true, batch: true } });
    if (!me) throw new HttpError(401, "Unauthorized");
    const yearScope = me.year != null ? [{ assignYear: null }, { assignYear: me.year }] : [{ assignYear: null }];
    const test = await db.test.findFirst({
      where: {
        id: testId,
        adminId: me.adminId,
        status: "PUBLISHED",
        OR: [
          { assignAll: true, OR: yearScope },
          ...(me.batch ? [{ assignBatches: { has: me.batch }, OR: yearScope }] : []),
          { assignments: { some: { studentId } } },
        ],
      },
    });
    if (!test) throw new HttpError(404, "Test not found");
    const questions = await getStartQuestions(testId);
    if (questions.length === 0) throw new HttpError(409, "This test has no questions yet");

    const now = Date.now();
    let attempt = await db.attempt.findUnique({ where: { testId_studentId: { testId, studentId } } });

    if (attempt && attempt.status === "IN_PROGRESS" && now > attempt.expiresAt.getTime() + GRACE_MS) {
      await finalizeAttempt(attempt.id, "EXPIRED");
      attempt = await db.attempt.findUnique({ where: { id: attempt.id } });
    }
    if (attempt && attempt.status !== "IN_PROGRESS") {
      return res.status(409).json({ error: "You have already attempted this test.", attemptId: attempt.id, finished: true });
    }

    let isNewAttempt = false;
    if (!attempt) {
      if (test.startAt && test.startAt.getTime() > now) throw new HttpError(403, "This test has not opened yet");
      if (test.endAt && test.endAt.getTime() <= now) throw new HttpError(403, "This test has closed");
      const byDuration = now + test.durationMin * 60_000;
      const expiresAt = new Date(test.endAt ? Math.min(byDuration, test.endAt.getTime()) : byDuration);
      try {
        attempt = await db.attempt.create({ data: { testId, studentId, expiresAt } });
        isNewAttempt = true;
        await audit(`student:${studentId}`, "attempt.start", { testId, attemptId: attempt.id });
      } catch (e) {
        if ((e as { code?: string }).code !== "P2002") throw e;
        attempt = await db.attempt.findUniqueOrThrow({ where: { testId_studentId: { testId, studentId } } });
      }
    }

    let violationCount = attempt.violationCount;
    if (!isNewAttempt && !resumeCounted && test.tabSwitchGuard) {
      const recorded = await recordAttemptEvents(attempt.id, studentId, ["TAB_HIDDEN"], violationCount);
      violationCount = recorded.violationCount;
      if (recorded.autoSubmitted) {
        return res.status(409).json({
          error: "Warning limit exceeded. Your test has been autosaved and submitted.",
          attemptId: attempt.id,
          finished: true,
        });
      }
    }

    const saved = isNewAttempt
      ? []
      : await db.answer.findMany({ where: { attemptId: attempt.id }, select: { questionId: true, selectedOption: true } });
    return res.json({
      attemptId: attempt.id,
      title: test.title,
      durationMin: test.durationMin,
      expiresAt: attempt.expiresAt,
      serverNow: now,
      resumed: !isNewAttempt,
      violationCount,
      maxWarnings: MAX_TAB_WARNINGS,
      tabSwitchGuard: test.tabSwitchGuard,
      questions,
      answers: Object.fromEntries(saved.map((a) => [a.questionId, a.selectedOption])),
    });
  }),
);

studentRouter.put(
  "/attempts/:id/answers",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const attemptId = parseParam(idSchema, req.params.id);
    const body = parseJson(req, answersSchema, 128 * 1024);

    if (!memHit(`autosave:${studentId}`, AUTOSAVE_RATE_LIMIT, 60_000)) {
      throw new HttpError(429, "Saving too quickly");
    }

    const attempt = await loadAttemptLite(attemptId, studentId);
    if (attempt.status !== "IN_PROGRESS") {
      return res.status(409).json({ error: "This attempt is already finished.", expired: true });
    }
    if (Date.now() > attempt.expiresAt.getTime() + GRACE_MS) {
      await finalizeAttempt(attempt.id, "EXPIRED");
      return res.status(409).json({ error: "Time is up. Your test has been submitted.", expired: true });
    }

    const optionCount = await getOptionCounts(attempt.testId);
    const dedup = new Map<string, number | null>();
    for (const a of body.answers) {
      const count = optionCount.get(a.questionId);
      if (count === undefined) throw new HttpError(400, "Invalid question");
      if (a.selectedOption !== null && a.selectedOption >= count) throw new HttpError(400, "Invalid option");
      dedup.set(a.questionId, a.selectedOption);
    }

    const values = Prisma.join(
      [...dedup].map(([questionId, selectedOption]) => Prisma.sql`(${attemptId}, ${questionId}, ${selectedOption}::int)`),
    );
    await db.$executeRaw`
      INSERT INTO answers (attempt_id, question_id, selected_option, answered_at)
      SELECT attempt_id, question_id, selected_option, now()
      FROM (VALUES ${values}) AS v(attempt_id, question_id, selected_option)
      ON CONFLICT (attempt_id, question_id)
      DO UPDATE SET selected_option = EXCLUDED.selected_option, answered_at = now()`;

    return res.json({ saved: dedup.size, serverNow: Date.now() });
  }),
);

studentRouter.post(
  "/attempts/:id/events",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const attemptId = parseParam(idSchema, req.params.id);
    const body = parseJson(req, eventBatchSchema, 8192);

    if (!memHit(`events:${studentId}`, EVENTS_RATE_LIMIT, 60_000)) {
      throw new HttpError(429, "Too many events");
    }

    const attempt = await loadAttemptLite(attemptId, studentId);
    if (attempt.status !== "IN_PROGRESS" || Date.now() > attempt.expiresAt.getTime() + GRACE_MS) {
      return res.json({
        ok: true,
        ignored: true,
        violationCount: attempt.violationCount,
        maxWarnings: MAX_TAB_WARNINGS,
        autoSubmitted: attempt.status !== "IN_PROGRESS",
      });
    }
    if (!attempt.test.tabSwitchGuard) {
      return res.json({
        ok: true,
        ignored: true,
        violationCount: attempt.violationCount,
        maxWarnings: MAX_TAB_WARNINGS,
        autoSubmitted: false,
      });
    }

    const types = "events" in body ? body.events.map((e) => e.type) : [body.type];
    const { violationCount, autoSubmitted } = await recordAttemptEvents(attemptId, studentId, types, attempt.violationCount);

    return res.json({
      ok: true,
      violationCount,
      maxWarnings: MAX_TAB_WARNINGS,
      autoSubmitted,
    });
  }),
);

studentRouter.post(
  "/attempts/:id/submit",
  route(async (req, res) => {
    assertSameOrigin(req);
    const { userId: studentId } = await requireStudent(req);
    const attemptId = parseParam(idSchema, req.params.id);
    const r = await finalizeAttempt(attemptId, "SUBMITTED", {
      studentId,
      decideFromDeadline: true,
      auditAction: "attempt.submit",
    });

    const visible = resultsVisible({ holdResults: r.holdResults ?? false, resultsReleasedAt: r.resultsReleasedAt ?? null });
    return res.json({
      attemptId: r.attemptId,
      status: r.status,
      resultVisible: visible,
      ...(visible ? { score: r.score, totalMarks: r.totalMarks, correct: r.correct, wrong: r.wrong, unanswered: r.unanswered } : {}),
    });
  }),
);

studentRouter.get(
  "/attempts/:id/result",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const attemptId = parseParam(idSchema, req.params.id);
    const attempt = await loadOwnedAttempt(attemptId, studentId);

    if (attempt.status === "IN_PROGRESS") throw new HttpError(409, "Finish the test to see your result");

    const base = {
      attemptId,
      testTitle: attempt.test.title,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      violationCount: attempt.violationCount,
      terminationReason: attempt.terminationReason,
    };
    if (!resultsVisible(attempt.test)) {
      return res.json({ ...base, released: false });
    }

    const [questions, answers] = await Promise.all([
      db.question.findMany({
        where: { testId: attempt.testId },
        orderBy: { order: "asc" },
        select: { id: true, text: true, options: true, correctOption: true, explanation: true, marks: true },
      }),
      db.answer.findMany({ where: { attemptId }, select: { questionId: true, selectedOption: true } }),
    ]);
    const picked = new Map(answers.map((a) => [a.questionId, a.selectedOption] as const));
    const negativeMarking = attempt.test.negativeMarking ?? 0;
    const r = scoreAttempt(questions, picked, negativeMarking);
    const score = attempt.score ?? Math.round(r.score);
    const total = r.totalMarks;
    const review = attempt.test.showAnswers
      ? questions.map((q) => {
          const selectedOption = picked.get(q.id) ?? null;
          const isCorrect = selectedOption !== null && q.correctOption !== null && selectedOption === q.correctOption;
          const marksEarned =
            selectedOption === null
              ? 0
              : isCorrect
                ? q.marks
                : negativeMarking > 0
                  ? -Math.round(q.marks * negativeMarking * 100) / 100
                  : 0;
          return { ...q, selectedOption, marksEarned };
        })
      : undefined;

    return res.json({
      ...base,
      released: true,
      showAnswers: attempt.test.showAnswers,
      explanationUrl: attempt.test.explanationUrl ?? null,
      negativeMarking,
      score,
      totalMarks: total,
      percentage: total > 0 ? Math.round((score / total) * 1000) / 10 : 0,
      correct: r.correct,
      wrong: r.wrong,
      unanswered: r.unanswered,
      review,
    });
  }),
);

studentRouter.get(
  "/results",
  route(async (req, res) => {
    const { userId: studentId } = await requireStudent(req);
    const attempts = await db.attempt.findMany({
      where: { studentId, status: { not: "IN_PROGRESS" } },
      orderBy: { submittedAt: "desc" },
      take: 100,
      select: { id: true, score: true, status: true, submittedAt: true, violationCount: true, terminationReason: true, test: { select: { title: true, totalMarks: true, holdResults: true, showAnswers: true, explanationUrl: true, resultsReleasedAt: true } } },
    });
    return res.json({
      items: attempts.map((a) => {
        const visible = resultsVisible(a.test);
        return {
          id: a.id,
          title: a.test.title,
          status: a.status,
          submittedAt: a.submittedAt,
          violationCount: a.violationCount,
          terminationReason: a.terminationReason,
          released: visible,
          showAnswers: visible && a.test.showAnswers,
          explanationUrl: visible ? a.test.explanationUrl ?? null : null,
          score: visible ? a.score : null,
          totalMarks: visible ? a.test.totalMarks : null,
        };
      }),
    });
  }),
);
