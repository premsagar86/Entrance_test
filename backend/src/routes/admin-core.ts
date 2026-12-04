import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { env } from "../lib/env.js";
import { HttpError, assertSameOrigin, requireAdmin } from "../lib/auth.js";
import { parseJson, parseParam, readBodyText, route } from "../lib/http.js";
import { audit } from "../lib/audit.js";
import { announcementStatus } from "../lib/announcements.js";
import { announcementFields, endAfterStart } from "../lib/announcement-schema.js";
import { MISSING_DOB_HASH, hashDob, normalizeDob, parseImportDob } from "../lib/crypto.js";
import { MAX_IMPORT_BYTES, parseStudentImportCsv } from "../lib/student-import.js";
import { PASS_PERCENT } from "../lib/results.js";

export const adminCoreRouter = Router();

const idSchema = z.string().min(1).max(40);
const annCreateSchema = z.strictObject(announcementFields).refine(endAfterStart, "End must be after the start");
const annPatchSchema = z
  .strictObject({
    title: announcementFields.title.optional(),
    body: announcementFields.body.optional(),
    type: announcementFields.type.optional(),
    audience: announcementFields.audience.optional(),
    startsAt: announcementFields.startsAt,
    endsAt: announcementFields.endsAt,
    isActive: announcementFields.isActive,
  })
  .refine(endAfterStart, "End must be after the start");

const studentCreateSchema = z.strictObject({
  email: z.email().max(254),
  name: z.string().min(1).max(120),
  rollNo: z.string().min(1).max(40).optional(),
  dob: z.string().max(10),
  batch: z.string().max(60).optional(),
});

const studentPatchSchema = z.strictObject({
  email: z.email().max(254).optional(),
  name: z.string().min(1).max(120).optional(),
  rollNo: z.string().min(1).max(40).nullable().optional(),
  batch: z.string().max(60).nullable().optional(),
  dob: z.string().max(10).nullable().optional(),
});

const DAYS = 14;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

adminCoreRouter.get(
  "/overview",
  route(async (req, res) => {
    await requireAdmin(req);
    const now = new Date();
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (DAYS - 1)));
    const days = Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      return { key: dayKey(d), iso: d.toISOString() };
    });

    const [kpiRows, scoreBuckets, dailyRows, live, upcoming] = await Promise.all([
      db.$queryRaw<{ students: number; tests: number; published: number; attempts: number }[]>`
        SELECT
          (SELECT count(*)::int FROM students) AS students,
          (SELECT count(*)::int FROM tests) AS tests,
          (SELECT count(*)::int FROM tests WHERE status = 'PUBLISHED') AS published,
          (SELECT count(*)::int FROM attempts WHERE status <> 'IN_PROGRESS') AS attempts`,
      db.$queryRaw<{ bucket: number; cnt: number; passed: number }[]>`
        SELECT
          LEAST(9, GREATEST(0, FLOOR(LEAST(100, GREATEST(0, (a.score::float / t.total_marks) * 100)) / 10)))::int AS bucket,
          count(*)::int AS cnt,
          SUM(CASE WHEN LEAST(100, GREATEST(0, (a.score::float / t.total_marks) * 100)) >= ${PASS_PERCENT} THEN 1 ELSE 0 END)::int AS passed
        FROM attempts a
        JOIN tests t ON t.id = a.test_id
        WHERE a.status <> 'IN_PROGRESS' AND a.score IS NOT NULL AND t.total_marks > 0
        GROUP BY 1`,
      db.$queryRaw<{ kind: string; day: string; cnt: number }[]>`
        SELECT 'attempts' AS kind, to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS cnt FROM attempts WHERE started_at >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'students', to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int FROM students WHERE "createdAt" >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'tests', to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int FROM tests WHERE created_at >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'published', to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int FROM tests WHERE created_at >= ${since} AND status = 'PUBLISHED' GROUP BY 2`,
      db.test.findMany({
        where: { status: "PUBLISHED", startAt: { lte: now }, OR: [{ endAt: null }, { endAt: { gt: now } }] },
        orderBy: { startAt: "desc" },
        take: 5,
        select: { id: true, title: true, endAt: true, _count: { select: { assignments: true, attempts: { where: { status: "IN_PROGRESS" } } } } },
      }),
      db.test.findMany({
        where: { status: "PUBLISHED", startAt: { gt: now } },
        orderBy: { startAt: "asc" },
        take: 5,
        select: { id: true, title: true, startAt: true, durationMin: true, _count: { select: { assignments: true } } },
      }),
    ]);

    const { students, tests, published, attempts } = kpiRows[0] ?? { students: 0, tests: 0, published: 0, attempts: 0 };
    const buckets = Array.from({ length: 10 }, () => 0);
    let totalScored = 0;
    let passed = 0;
    for (const r of scoreBuckets) {
      if (r.bucket >= 0 && r.bucket <= 9) buckets[r.bucket] = r.cnt;
      totalScored += r.cnt;
      passed += r.passed;
    }
    const failed = totalScored - passed;
    const passRate = totalScored ? Math.round((passed / totalScored) * 100) : 0;

    const dayIndex = new Map(days.map((d, i) => [d.key, i]));
    const seriesFor = (kind: string) => {
      const out = days.map(() => 0);
      for (const r of dailyRows) {
        if (r.kind !== kind) continue;
        const idx = dayIndex.get(r.day);
        if (idx !== undefined) out[idx] = r.cnt;
      }
      return out;
    };

    const attemptsPerDay = seriesFor("attempts");
    return res.json({
      students,
      tests,
      published,
      attempts,
      buckets,
      totalScored,
      passed,
      failed,
      passRate,
      passPercent: PASS_PERCENT,
      days: days.map((d) => d.iso),
      attemptsPerDay,
      studentsPerDay: seriesFor("students"),
      testsPerDay: seriesFor("tests"),
      publishedPerDay: seriesFor("published"),
      attemptsInWindow: attemptsPerDay.reduce((s, n) => s + n, 0),
      live,
      upcoming,
    });
  }),
);

adminCoreRouter.get(
  "/batches",
  route(async (req, res) => {
    await requireAdmin(req);
    const [groups, total] = await Promise.all([
      db.student.groupBy({ by: ["batch"], where: { batch: { not: null } }, _count: { _all: true }, orderBy: { batch: "asc" } }),
      db.student.count(),
    ]);
    const items = groups.filter((g) => g.batch && g.batch.trim()).map((g) => ({ name: g.batch as string, count: g._count._all }));
    return res.json({ items, total });
  }),
);

adminCoreRouter.get(
  "/announcements",
  route(async (req, res) => {
    await requireAdmin(req);
    const items = await db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
    return res.json({ items: items.map((a) => ({ ...a, status: announcementStatus(a) })) });
  }),
);

adminCoreRouter.post(
  "/announcements",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const b = parseJson(req, annCreateSchema);
    const a = await db.announcement.create({
      data: {
        title: b.title,
        body: b.body,
        type: b.type,
        audience: b.audience,
        startsAt: b.startsAt ? new Date(b.startsAt) : null,
        endsAt: b.endsAt ? new Date(b.endsAt) : null,
        isActive: b.isActive ?? true,
        createdBy: admin.userId,
      },
      select: { id: true },
    });
    await audit(`admin:${admin.userId}`, "announcement.create", { id: a.id, type: b.type, audience: b.audience });
    return res.status(201).json({ id: a.id });
  }),
);

adminCoreRouter.patch(
  "/announcements/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const b = parseJson(req, annPatchSchema);
    const existing = await db.announcement.findUnique({ where: { id }, select: { startsAt: true, endsAt: true } });
    if (!existing) return res.status(404).json({ error: "Not found" });

    const start = b.startsAt === undefined ? existing.startsAt : b.startsAt ? new Date(b.startsAt) : null;
    const end = b.endsAt === undefined ? existing.endsAt : b.endsAt ? new Date(b.endsAt) : null;
    if (start && end && end <= start) return res.status(400).json({ error: "End must be after the start" });

    await db.announcement.update({
      where: { id },
      data: {
        ...(b.title !== undefined && { title: b.title }),
        ...(b.body !== undefined && { body: b.body }),
        ...(b.type !== undefined && { type: b.type }),
        ...(b.audience !== undefined && { audience: b.audience }),
        ...(b.isActive !== undefined && { isActive: b.isActive }),
        ...(b.startsAt !== undefined && { startsAt: start }),
        ...(b.endsAt !== undefined && { endsAt: end }),
      },
    });
    await audit(`admin:${admin.userId}`, "announcement.update", { id });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.delete(
  "/announcements/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const r = await db.announcement.deleteMany({ where: { id } });
    if (r.count === 0) return res.status(404).json({ error: "Not found" });
    await audit(`admin:${admin.userId}`, "announcement.delete", { id });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.get(
  "/students",
  route(async (req, res) => {
    await requireAdmin(req);
    const page = Math.max(1, Math.min(100_000, Math.floor(Number(req.query.page ?? 1) || 1)));
    const q = String(req.query.q ?? "").slice(0, 100);
    const where = q
      ? { OR: [{ email: { contains: q, mode: "insensitive" as const } }, { name: { contains: q, mode: "insensitive" as const } }, { rollNo: { contains: q, mode: "insensitive" as const } }] }
      : {};
    const [items, total] = await Promise.all([
      db.student.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * 50,
        take: 50,
        select: { id: true, email: true, name: true, rollNo: true, batch: true, createdAt: true },
      }),
      db.student.count({ where }),
    ]);
    return res.json({ items, total, page });
  }),
);

adminCoreRouter.post(
  "/students",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const body = parseJson(req, studentCreateSchema);
    const dob = normalizeDob(body.dob);
    if (!dob) return res.status(400).json({ error: "DOB must be YYYY-MM-DD" });
    try {
      const s = await db.student.create({
        data: {
          email: body.email.trim().toLowerCase(),
          name: body.name.trim(),
          rollNo: body.rollNo?.trim() || null,
          batch: body.batch?.trim() || null,
          dobHash: hashDob(dob, env().DOB_PEPPER),
        },
        select: { id: true },
      });
      await audit(`admin:${admin.userId}`, "student.create", { id: s.id });
      return res.status(201).json({ id: s.id });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        return res.status(409).json({ error: "Email or roll number already exists" });
      }
      throw e;
    }
  }),
);

adminCoreRouter.post(
  "/students/import",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const text = readBodyText(req, MAX_IMPORT_BYTES);

    let parsed;
    try {
      parsed = parseStudentImportCsv(text, env().DOB_PEPPER);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid CSV");
    }

    const { valid, errors } = parsed;
    const result = valid.length > 0 ? await db.student.createMany({ data: valid, skipDuplicates: true }) : { count: 0 };
    await audit(`admin:${admin.userId}`, "student.import", { created: result.count, rejected: errors.length });
    return res.json({
      created: result.count,
      skippedExisting: valid.length - result.count,
      rejected: errors.length,
      errors: errors.slice(0, 100),
    });
  }),
);

adminCoreRouter.patch(
  "/students/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const body = parseJson(req, studentPatchSchema);
    const existing = await db.student.findUnique({ where: { id }, select: { rollNo: true, dobHash: true } });
    if (!existing) return res.status(404).json({ error: "Not found" });

    const { dob, email, name, rollNo, batch } = body;
    const nextRollNo = rollNo === undefined ? existing.rollNo : rollNo?.trim() || null;
    const data: Record<string, unknown> = {
      ...(email !== undefined && { email: email.trim().toLowerCase() }),
      ...(name !== undefined && { name: name.trim() }),
      ...(rollNo !== undefined && { rollNo: nextRollNo }),
      ...(batch !== undefined && { batch: batch?.trim() || null }),
    };

    if (dob !== undefined) {
      if (dob === null || !dob.trim()) {
        if (!nextRollNo) return res.status(400).json({ error: "DOB cannot be cleared without a roll number" });
        data.dobHash = MISSING_DOB_HASH;
      } else {
        const n = parseImportDob(dob);
        if (!n) return res.status(400).json({ error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" });
        data.dobHash = hashDob(n, env().DOB_PEPPER);
      }
    } else if (rollNo !== undefined && !nextRollNo && existing.dobHash === MISSING_DOB_HASH) {
      return res.status(400).json({ error: "Roll number cannot be cleared when DOB is missing" });
    }

    try {
      await db.student.update({ where: { id }, data });
    } catch (e) {
      if ((e as { code?: string }).code === "P2025") return res.status(404).json({ error: "Not found" });
      if ((e as { code?: string }).code === "P2002") return res.status(409).json({ error: "Email or roll number already exists" });
      throw e;
    }
    await audit(`admin:${admin.userId}`, "student.update", { id });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.delete(
  "/students/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const deleted = await db.$transaction(async (tx) => {
      const exists = await tx.student.findUnique({ where: { id }, select: { id: true } });
      if (!exists) return false;
      await tx.session.updateMany({ where: { userType: "STUDENT", userId: id }, data: { revokedAt: new Date() } });
      await tx.attempt.deleteMany({ where: { studentId: id } });
      await tx.student.delete({ where: { id } });
      return true;
    });
    if (!deleted) return res.status(404).json({ error: "Not found" });
    await audit(`admin:${admin.userId}`, "student.delete", { id });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.get(
  "/attempts/:id",
  route(async (req, res) => {
    await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const attempt = await db.attempt.findUnique({
      where: { id },
      include: {
        student: { select: { name: true, email: true, rollNo: true, batch: true } },
        test: { select: { title: true } },
        answers: { select: { questionId: true, selectedOption: true } },
      },
    });
    if (!attempt) return res.status(404).json({ error: "Not found" });
    const questions = await db.question.findMany({
      where: { testId: attempt.testId },
      orderBy: { order: "asc" },
      select: { id: true, text: true, options: true, correctOption: true, marks: true, order: true },
    });
    const picked = new Map(attempt.answers.map((a) => [a.questionId, a.selectedOption]));
    return res.json({
      id: attempt.id,
      status: attempt.status,
      score: attempt.score,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      student: attempt.student,
      testTitle: attempt.test.title,
      questions: questions.map((q) => ({ ...q, selectedOption: picked.get(q.id) ?? null })),
    });
  }),
);

adminCoreRouter.delete(
  "/attempts/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const attempt = await db.attempt.findUnique({ where: { id }, select: { testId: true, studentId: true, status: true, score: true } });
    if (!attempt) return res.status(404).json({ error: "Not found" });
    await db.attempt.delete({ where: { id } });
    await audit(`admin:${admin.userId}`, "attempt.delete", {
      attemptId: id,
      testId: attempt.testId,
      studentId: attempt.studentId,
      previousStatus: attempt.status,
      previousScore: attempt.score,
    });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.post(
  "/attempts/:id/reset",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const attempt = await db.attempt.findUnique({ where: { id }, select: { testId: true, studentId: true, status: true, score: true } });
    if (!attempt) return res.status(404).json({ error: "Not found" });
    await db.attempt.delete({ where: { id } });
    await audit(`admin:${admin.userId}`, "attempt.reset", {
      attemptId: id,
      testId: attempt.testId,
      studentId: attempt.studentId,
      previousStatus: attempt.status,
      previousScore: attempt.score,
    });
    return res.json({ ok: true });
  }),
);
