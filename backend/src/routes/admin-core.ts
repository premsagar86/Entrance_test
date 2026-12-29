import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { env } from "../lib/env.js";
import { HttpError, assertSameOrigin, requireAdmin } from "../lib/auth.js";
import { parseJson, parseParam, readBodyText, route } from "../lib/http.js";
import { audit } from "../lib/audit.js";
import { MISSING_DOB_HASH, hashDob, hashPassword, parseImportDob } from "../lib/crypto.js";
import { MAX_IMPORT_BYTES, parseStudentImportCsv } from "../lib/student-import.js";
import { PASS_PERCENT } from "../lib/results.js";
import { emitStudentEvent } from "../lib/live-events.js";
import { mergePresetBatches } from "../lib/batches.js";
import { findIdsByRollNo, findTakenRollNos } from "../lib/roll-number.js";
import { requireOwnedAttempt, requireOwnedStudent } from "../lib/admin-scope.js";
import { csvCell } from "../lib/csv.js";
import { normalizePerformanceBand } from "../lib/performance-bands.js";
import { formatAcademicYear, parseYearFilter } from "../lib/year.js";
import {
  loadStudentPerformanceDetail,
  normalizeStudentSort,
  queryAllFilteredStudentRows,
  queryStudentPerformancePage,
  queryStudentSectionsHierarchy,
} from "../lib/student-performance.js";

export const adminCoreRouter = Router();

const idSchema = z.string().min(1).max(40);

const studentCreateSchema = z
  .strictObject({
    email: z.union([z.email().max(254), z.literal("")]).nullable().optional(),
    name: z.string().trim().min(1).max(120),
    rollNo: z.string().trim().min(1).max(40),
    dob: z.string().max(10),
    year: z.coerce.number().int().min(1).max(4).optional(),
    batch: z.string().trim().min(1).max(60).optional(),
    section: z.string().trim().min(1).max(60).optional(),
  })
  .refine((v) => Boolean((v.section ?? v.batch)?.trim()), "Section is required");

const studentPatchSchema = z.strictObject({
  email: z.union([z.email().max(254), z.literal("")]).nullable().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  rollNo: z.string().trim().min(1).max(40).nullable().optional(),
  year: z.coerce.number().int().min(1).max(4).nullable().optional(),
  batch: z.string().trim().max(60).nullable().optional(),
  section: z.string().trim().max(60).nullable().optional(),
  dob: z.string().max(10).nullable().optional(),
});

const DAYS = 14;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

adminCoreRouter.get(
  "/overview",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const adminId = admin.userId;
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
          (SELECT count(*)::int FROM students WHERE admin_id = ${adminId}) AS students,
          (SELECT count(*)::int FROM tests WHERE admin_id = ${adminId}) AS tests,
          (SELECT count(*)::int FROM tests WHERE admin_id = ${adminId} AND status = 'PUBLISHED') AS published,
          (SELECT count(*)::int FROM attempts a JOIN tests t ON t.id = a.test_id WHERE t.admin_id = ${adminId} AND a.status <> 'IN_PROGRESS') AS attempts`,
      db.$queryRaw<{ bucket: number; cnt: number; passed: number }[]>`
        SELECT
          LEAST(9, GREATEST(0, FLOOR(LEAST(100, GREATEST(0, (a.score::float / t.total_marks) * 100)) / 10)))::int AS bucket,
          count(*)::int AS cnt,
          SUM(CASE WHEN LEAST(100, GREATEST(0, (a.score::float / t.total_marks) * 100)) >= ${PASS_PERCENT} THEN 1 ELSE 0 END)::int AS passed
        FROM attempts a
        JOIN tests t ON t.id = a.test_id
        WHERE t.admin_id = ${adminId} AND a.status <> 'IN_PROGRESS' AND a.score IS NOT NULL AND t.total_marks > 0
        GROUP BY 1`,
      db.$queryRaw<{ kind: string; day: string; cnt: number }[]>`
        SELECT 'attempts' AS kind, to_char(a.started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*)::int AS cnt
          FROM attempts a JOIN tests t ON t.id = a.test_id WHERE t.admin_id = ${adminId} AND a.started_at >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'students', to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int
          FROM students WHERE admin_id = ${adminId} AND "createdAt" >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'tests', to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int
          FROM tests WHERE admin_id = ${adminId} AND created_at >= ${since} GROUP BY 2
        UNION ALL
        SELECT 'published', to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'), count(*)::int
          FROM tests WHERE admin_id = ${adminId} AND created_at >= ${since} AND status = 'PUBLISHED' GROUP BY 2`,
      db.test.findMany({
        where: { adminId, status: "PUBLISHED", startAt: { lte: now }, OR: [{ endAt: null }, { endAt: { gt: now } }] },
        orderBy: { startAt: "desc" },
        take: 5,
        select: { id: true, title: true, endAt: true, _count: { select: { assignments: true, attempts: { where: { status: "IN_PROGRESS" } } } } },
      }),
      db.test.findMany({
        where: { adminId, status: "PUBLISHED", startAt: { gt: now } },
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
    const admin = await requireAdmin(req);
    const [groups, total] = await Promise.all([
      db.student.groupBy({
        by: ["batch"],
        where: { adminId: admin.userId, batch: { not: null } },
        _count: { _all: true },
        orderBy: { batch: "asc" },
      }),
      db.student.count({ where: { adminId: admin.userId } }),
    ]);
    const counts = new Map<string, number>();
    for (const g of groups) {
      const name = g.batch?.trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + g._count._all);
    }
    const items = mergePresetBatches(Array.from(counts.keys())).map((name) => ({
      name,
      count: counts.get(name) ?? 0,
    }));
    return res.json({ items, total });
  }),
);

adminCoreRouter.get(
  "/students/sections",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const year = parseYearFilter(req.query.year);
    const testId = String(req.query.testId ?? "").slice(0, 40).trim();
    const data = await queryStudentSectionsHierarchy({ adminId: admin.userId, year, testId });
    return res.json(data);
  }),
);

adminCoreRouter.get(
  "/students",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const page = Math.max(1, Math.min(100_000, Math.floor(Number(req.query.page ?? 1) || 1)));
    const q = String(req.query.q ?? "").slice(0, 100);
    const year = parseYearFilter(req.query.year);
    const batch = String(req.query.batch ?? "").slice(0, 60).trim();
    const band = normalizePerformanceBand(req.query.band);
    const testId = String(req.query.testId ?? "").slice(0, 40).trim();
    const sort = normalizeStudentSort(req.query.sort);

    const data = await queryStudentPerformancePage({
      adminId: admin.userId,
      page,
      pageSize: 50,
      q,
      year,
      batch,
      band,
      testId,
      sort,
    });
    return res.json(data);
  }),
);

adminCoreRouter.get(
  "/students/export",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const q = String(req.query.q ?? "").slice(0, 100);
    const year = parseYearFilter(req.query.year);
    const batch = String(req.query.batch ?? "").slice(0, 60).trim();
    const band = normalizePerformanceBand(req.query.band);
    const testId = String(req.query.testId ?? "").slice(0, 40).trim();
    const sort = normalizeStudentSort(req.query.sort);

    const rows = await queryAllFilteredStudentRows({ adminId: admin.userId, q, year, batch, band, testId, sort });
    const header = ["Name", "Email", "Roll No", "Year", "Batch", "Tests Completed", "Avg %", "Best %", "Joined"];
    const lines = [
      header.join(","),
      ...rows.map((r) =>
        [
          r.name,
          r.email ?? "",
          r.rollNo ?? "",
          r.year ? formatAcademicYear(r.year) : "",
          r.batch ?? "",
          r.testsCompleted,
          r.avgPct === null ? "" : `${r.avgPct}%`,
          r.bestPct === null ? "" : `${r.bestPct}%`,
          r.createdAt.slice(0, 10),
        ]
          .map(csvCell)
          .join(","),
      ),
    ];

    await audit(`admin:${admin.userId}`, "students.export", { year: year ?? "all", batch: batch || "all", band, rows: rows.length });
    const safeBatch = (batch || "all-students").replace(/[^\w\- ]/g, "").trim().replace(/\s+/g, "-").slice(0, 40) || "students";
    const yearSlug = year === undefined ? "" : `${year}-`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${yearSlug}${safeBatch}-${band}.csv"`);
    res.setHeader("Cache-Control", "no-store");
    return res.send("\uFEFF" + lines.join("\r\n"));
  }),
);

adminCoreRouter.get(
  "/students/:id/performance",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const detail = await loadStudentPerformanceDetail(id, admin.userId);
    if (!detail) return res.status(404).json({ error: "Not found" });
    return res.json(detail);
  }),
);

adminCoreRouter.post(
  "/students",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const body = parseJson(req, studentCreateSchema);
    const dob = parseImportDob(body.dob);
    if (!dob) return res.status(400).json({ error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" });
    const rollNo = body.rollNo.trim().toUpperCase();
    const section = (body.section ?? body.batch ?? "").trim().toUpperCase();
    const email = body.email?.trim().toLowerCase() || null;
    const passwordHash = await hashPassword(rollNo.toLowerCase());
    if ((await findIdsByRollNo(rollNo)).length > 0) {
      return res.status(409).json({ error: "Roll number or email already exists" });
    }
    try {
      const s = await db.student.create({
        data: {
          adminId: admin.userId,
          email,
          name: body.name.trim().toUpperCase(),
          rollNo,
          year: body.year ?? null,
          batch: section,
          dobHash: hashDob(dob, env().DOB_PEPPER),
          passwordHash,
        },
        select: { id: true },
      });
      await audit(`admin:${admin.userId}`, "student.create", { id: s.id });
      return res.status(201).json({ id: s.id });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") {
        return res.status(409).json({ error: "Roll number or email already exists" });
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
    const taken = await findTakenRollNos(valid.map((row) => row.rollNo));
    const fresh = valid.filter((row) => !taken.has(row.rollNo));
    const rowsWithHashes = fresh.length > 0
      ? await Promise.all(
          fresh.map(async (row) => ({
            ...row,
            adminId: admin.userId,
            passwordHash: row.rollNo ? await hashPassword(row.rollNo.trim().toLowerCase()) : null,
          })),
        )
      : [];
    const result =
      rowsWithHashes.length > 0
        ? await db.student.createMany({
            data: rowsWithHashes,
            skipDuplicates: true,
          })
        : { count: 0 };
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
    const existing = await requireOwnedStudent(id, admin.userId);

    const { dob, email, name, rollNo, year, batch, section } = body;
    const nextRollNo = rollNo === undefined ? existing.rollNo : rollNo?.trim().toUpperCase() || null;
    const nextBatch = section !== undefined ? section?.trim().toUpperCase() || null : batch !== undefined ? batch?.trim().toUpperCase() || null : undefined;
    const data: Record<string, unknown> = {
      ...(email !== undefined && { email: email ? email.trim().toLowerCase() : null }),
      ...(name !== undefined && { name: name.trim().toUpperCase() }),
      ...(rollNo !== undefined && { rollNo: nextRollNo }),
      ...(year !== undefined && { year }),
      ...(nextBatch !== undefined && { batch: nextBatch }),
    };

    if (rollNo !== undefined) {
      data.passwordHash = nextRollNo ? await hashPassword(nextRollNo.toLowerCase()) : null;
    }

    if (dob !== undefined) {
      if (dob === null || !dob.trim()) {
        if (!nextRollNo && !existing.passwordHash) return res.status(400).json({ error: "DOB cannot be cleared without a roll number or password" });
        data.dobHash = MISSING_DOB_HASH;
      } else {
        const n = parseImportDob(dob);
        if (!n) return res.status(400).json({ error: "DOB must be YYYY-MM-DD or DD-MM-YYYY" });
        data.dobHash = hashDob(n, env().DOB_PEPPER);
      }
    } else if (rollNo !== undefined && !nextRollNo && existing.dobHash === MISSING_DOB_HASH && !existing.passwordHash) {
      return res.status(400).json({ error: "Roll number cannot be cleared when DOB and password are missing" });
    }

    if (rollNo !== undefined && nextRollNo && (await findIdsByRollNo(nextRollNo, id)).length > 0) {
      return res.status(409).json({ error: "Email or roll number already exists" });
    }

    let updated;
    try {
      updated = await db.student.update({
        where: { id },
        data,
        select: { id: true, email: true, name: true, rollNo: true, batch: true, dobHash: true, createdAt: true },
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2025") return res.status(404).json({ error: "Not found" });
      if ((e as { code?: string }).code === "P2002") return res.status(409).json({ error: "Email or roll number already exists" });
      throw e;
    }
    await audit(`admin:${admin.userId}`, "student.update", { id });
    emitStudentEvent("profile", { studentId: id, adminId: admin.userId });
    const { dobHash, ...student } = updated;
    return res.json({ ok: true, student: { ...student, hasDob: dobHash !== MISSING_DOB_HASH } });
  }),
);

adminCoreRouter.delete(
  "/students/:id",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const deleted = await db.$transaction(async (tx) => {
      const exists = await tx.student.findFirst({ where: { id, adminId: admin.userId }, select: { id: true } });
      if (!exists) return false;
      await tx.session.updateMany({ where: { userType: "STUDENT", userId: id }, data: { revokedAt: new Date() } });
      await tx.attempt.deleteMany({ where: { studentId: id } });
      await tx.student.delete({ where: { id } });
      return true;
    });
    if (!deleted) return res.status(404).json({ error: "Not found" });
    await audit(`admin:${admin.userId}`, "student.delete", { id });
    emitStudentEvent("profile", { studentId: id, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.get(
  "/attempts/:id",
  route(async (req, res) => {
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const attempt = await db.attempt.findFirst({
      where: { id, test: { adminId: admin.userId } },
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
      violationCount: attempt.violationCount,
      terminationReason: attempt.terminationReason,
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
    const attempt = await requireOwnedAttempt(id, admin.userId);
    await db.attempt.delete({ where: { id } });
    await audit(`admin:${admin.userId}`, "attempt.delete", {
      attemptId: id,
      testId: attempt.testId,
      studentId: attempt.studentId,
      previousStatus: attempt.status,
      previousScore: attempt.score,
    });
    emitStudentEvent("tests", { testId: attempt.testId, studentId: attempt.studentId, adminId: admin.userId });
    emitStudentEvent("results", { testId: attempt.testId, studentId: attempt.studentId, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);

adminCoreRouter.post(
  "/attempts/:id/reset",
  route(async (req, res) => {
    assertSameOrigin(req);
    const admin = await requireAdmin(req);
    const id = parseParam(idSchema, req.params.id);
    const attempt = await requireOwnedAttempt(id, admin.userId);
    await db.attempt.delete({ where: { id } });
    await audit(`admin:${admin.userId}`, "attempt.reset", {
      attemptId: id,
      testId: attempt.testId,
      studentId: attempt.studentId,
      previousStatus: attempt.status,
      previousScore: attempt.score,
    });
    emitStudentEvent("tests", { testId: attempt.testId, studentId: attempt.studentId, adminId: admin.userId });
    emitStudentEvent("results", { testId: attempt.testId, studentId: attempt.studentId, adminId: admin.userId });
    return res.json({ ok: true });
  }),
);
