import { Prisma } from "@prisma/client";
import { db } from "./db.js";
import { MISSING_DOB_HASH } from "./crypto.js";
import { PASS_PERCENT } from "./results.js";
import type { PerformanceBand } from "./performance-bands.js";
import type { AcademicYear, YearFilter } from "./year.js";

export type StudentSort = "recent" | "avgDesc" | "avgAsc" | "testsDesc" | "name";

export function normalizeStudentSort(raw: unknown): StudentSort {
  if (raw === "avgDesc" || raw === "avgAsc" || raw === "testsDesc" || raw === "name") return raw;
  return "recent";
}

export interface StudentPerformanceQuery {
  adminId: string;
  page: number;
  pageSize: number;
  q: string;
  year?: YearFilter;
  batch: string;
  band: PerformanceBand;
  testId: string;
  sort: StudentSort;
}

export interface StudentPerformanceRow {
  id: string;
  email: string | null;
  name: string;
  rollNo: string | null;
  year: number | null;
  batch: string | null;
  hasDob: boolean;
  hasPassword: boolean;
  createdAt: string;
  testsCompleted: number;
  avgPct: number | null;
  bestPct: number | null;
  lastSubmittedAt: string | null;
}

export interface SectionHierarchyRow {
  batch: string;
  studentCount: number;
  withAttempts: number;
  avgPct: number | null;
  passRate: number | null;
}

export interface StudentHierarchyResult {
  yearCounts: {
    all: number;
    y1: number;
    y2: number;
    y3: number;
    y4: number;
    unassigned: number;
  };
  sections: SectionHierarchyRow[];
}

export interface BandCounts {
  all: number;
  lt40: number;
  b40to75: number;
  gt75: number;
  p100: number;
  none: number;
}

export interface StudentPerformancePage {
  items: StudentPerformanceRow[];
  total: number;
  page: number;
  bandCounts: BandCounts;
  summary: {
    matched: number;
    withAttempts: number;
    avgPct: number | null;
    passRate: number | null;
    perfectCount: number;
  };
}

function buildBandClause(band: PerformanceBand): Prisma.Sql {
  switch (band) {
    case "lt40":
      return Prisma.sql`AND s.tests_completed > 0 AND s.avg_pct < 40`;
    case "40to75":
      return Prisma.sql`AND s.tests_completed > 0 AND s.avg_pct >= 40 AND s.avg_pct <= 75`;
    case "gt75":
      return Prisma.sql`AND s.tests_completed > 0 AND s.avg_pct > 75`;
    case "100":
      return Prisma.sql`AND s.tests_completed > 0 AND s.avg_pct >= 100`;
    case "none":
      return Prisma.sql`AND s.tests_completed = 0`;
    default:
      return Prisma.sql``;
  }
}

function buildOrderClause(sort: StudentSort): Prisma.Sql {
  switch (sort) {
    case "avgDesc":
      return Prisma.sql`ORDER BY s.avg_pct DESC NULLS LAST, s.tests_completed DESC, s.name ASC`;
    case "avgAsc":
      return Prisma.sql`ORDER BY s.avg_pct ASC NULLS LAST, s.tests_completed DESC, s.name ASC`;
    case "testsDesc":
      return Prisma.sql`ORDER BY s.tests_completed DESC, s.avg_pct DESC NULLS LAST, s.name ASC`;
    case "name":
      return Prisma.sql`ORDER BY LOWER(s.name) ASC, s.created_at DESC`;
    default:
      return Prisma.sql`ORDER BY s.created_at DESC`;
  }
}

function buildYearClause(year?: YearFilter): Prisma.Sql {
  if (year === "unassigned") return Prisma.sql`AND year IS NULL`;
  if (year === 1 || year === 2 || year === 3 || year === 4) return Prisma.sql`AND year = ${year}`;
  return Prisma.sql``;
}

function buildBatchClause(batch: string): Prisma.Sql {
  const trimmed = batch.trim();
  if (!trimmed) return Prisma.sql``;
  if (trimmed === "__none__") return Prisma.sql`AND (batch IS NULL OR BTRIM(batch) = '')`;
  return Prisma.sql`AND batch = ${trimmed}`;
}

function buildCte(adminId: string, q: string, year: YearFilter | undefined, batch: string, testId: string): Prisma.Sql {
  const needle = `%${q.trim()}%`;
  const hasQ = q.trim().length > 0;
  const yearClause = buildYearClause(year);
  const batchClause = buildBatchClause(batch);
  const hasTest = testId.trim().length > 0;

  return Prisma.sql`
    WITH base_students AS (
      SELECT id, email, name, roll_no, year, batch, dob_hash, password_hash, "createdAt" AS created_at
      FROM students
      WHERE admin_id = ${adminId}
        ${yearClause}
        ${batchClause}
        ${hasQ ? Prisma.sql`AND (COALESCE(email, '') ILIKE ${needle} OR name ILIKE ${needle} OR COALESCE(roll_no, '') ILIKE ${needle})` : Prisma.sql``}
    ),
    attempt_pcts AS (
      SELECT
        a.student_id,
        LEAST(100.0, GREATEST(0.0, (COALESCE(a.score, 0)::float / t.total_marks::float) * 100.0)) AS pct,
        a.submitted_at
      FROM attempts a
      JOIN tests t ON t.id = a.test_id
      WHERE a.status <> 'IN_PROGRESS'
        AND t.admin_id = ${adminId}
        AND t.total_marks > 0
        ${hasTest ? Prisma.sql`AND a.test_id = ${testId.trim()}` : Prisma.sql``}
    ),
    scored_students AS (
      SELECT
        b.id,
        b.email,
        b.name,
        b.roll_no,
        b.year,
        b.batch,
        b.dob_hash,
        b.password_hash,
        b.created_at,
        COUNT(ap.pct)::int AS tests_completed,
        ROUND(AVG(ap.pct)::numeric, 1)::float AS avg_pct,
        ROUND(MAX(ap.pct)::numeric, 1)::float AS best_pct,
        MAX(ap.submitted_at) AS last_submitted_at
      FROM base_students b
      LEFT JOIN attempt_pcts ap ON ap.student_id = b.id
      GROUP BY b.id, b.email, b.name, b.roll_no, b.year, b.batch, b.dob_hash, b.password_hash, b.created_at
    )`;
}

export async function queryStudentSectionsHierarchy(opts: {
  adminId: string;
  year?: YearFilter;
  testId?: string;
}): Promise<StudentHierarchyResult> {
  const cte = buildCte(opts.adminId, "", opts.year, "", opts.testId ?? "");
  const [yearRows, sectionRows] = await Promise.all([
    db.$queryRaw<
      Array<{ all: number; y1: number; y2: number; y3: number; y4: number; unassigned: number }>
    >`
      SELECT
        COUNT(*)::int AS "all",
        COUNT(*) FILTER (WHERE year = 1)::int AS "y1",
        COUNT(*) FILTER (WHERE year = 2)::int AS "y2",
        COUNT(*) FILTER (WHERE year = 3)::int AS "y3",
        COUNT(*) FILTER (WHERE year = 4)::int AS "y4",
        COUNT(*) FILTER (WHERE year IS NULL)::int AS "unassigned"
      FROM students
      WHERE admin_id = ${opts.adminId}`,
    db.$queryRaw<
      Array<{
        batch: string;
        studentCount: number;
        withAttempts: number;
        avgPct: number | null;
        passedCount: number;
      }>
    >`
      ${cte}
      SELECT
        COALESCE(NULLIF(BTRIM(s.batch), ''), '__none__') AS "batch",
        COUNT(*)::int AS "studentCount",
        COUNT(*) FILTER (WHERE s.tests_completed > 0)::int AS "withAttempts",
        ROUND(AVG(s.avg_pct) FILTER (WHERE s.tests_completed > 0)::numeric, 1)::float AS "avgPct",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct >= ${PASS_PERCENT})::int AS "passedCount"
      FROM scored_students s
      GROUP BY 1
      ORDER BY CASE WHEN COALESCE(NULLIF(BTRIM(s.batch), ''), '__none__') = '__none__' THEN 1 ELSE 0 END, 1 ASC`,
  ]);

  const yc = yearRows[0] ?? { all: 0, y1: 0, y2: 0, y3: 0, y4: 0, unassigned: 0 };
  return {
    yearCounts: yc,
    sections: sectionRows.map((r) => ({
      batch: r.batch,
      studentCount: r.studentCount,
      withAttempts: r.withAttempts,
      avgPct: r.avgPct,
      passRate: r.withAttempts > 0 ? Math.round((r.passedCount / r.withAttempts) * 1000) / 10 : null,
    })),
  };
}

export async function queryStudentPerformancePage(opts: StudentPerformanceQuery): Promise<StudentPerformancePage> {
  const cte = buildCte(opts.adminId, opts.q, opts.year, opts.batch, opts.testId);
  const bandClause = buildBandClause(opts.band);
  const orderClause = buildOrderClause(opts.sort);
  const offset = (opts.page - 1) * opts.pageSize;

  const [statsRows, rawRows] = await Promise.all([
    db.$queryRaw<
      Array<{
        allCount: number;
        lt40: number;
        b40to75: number;
        gt75: number;
        p100: number;
        none: number;
        filteredTotal: number;
        withAttempts: number;
        groupAvg: number | null;
        passedCount: number;
      }>
    >`
      ${cte}
      SELECT
        COUNT(*)::int AS "allCount",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct < 40)::int AS "lt40",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct >= 40 AND s.avg_pct <= 75)::int AS "b40to75",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct > 75)::int AS "gt75",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct >= 100)::int AS "p100",
        COUNT(*) FILTER (WHERE s.tests_completed = 0)::int AS "none",
        COUNT(*) FILTER (WHERE 1 = 1 ${bandClause})::int AS "filteredTotal",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 ${bandClause})::int AS "withAttempts",
        ROUND(AVG(s.avg_pct) FILTER (WHERE s.tests_completed > 0 ${bandClause})::numeric, 1)::float AS "groupAvg",
        COUNT(*) FILTER (WHERE s.tests_completed > 0 AND s.avg_pct >= ${PASS_PERCENT} ${bandClause})::int AS "passedCount"
      FROM scored_students s`,
    db.$queryRaw<
      Array<{
        id: string;
        email: string | null;
        name: string;
        rollNo: string | null;
        year: number | null;
        batch: string | null;
        dobHash: string;
        passwordHash: string | null;
        createdAt: Date;
        testsCompleted: number;
        avgPct: number | null;
        bestPct: number | null;
        lastSubmittedAt: Date | null;
      }>
    >`
      ${cte}
      SELECT
        s.id,
        s.email,
        s.name,
        s.roll_no AS "rollNo",
        s.year,
        s.batch,
        s.dob_hash AS "dobHash",
        s.password_hash AS "passwordHash",
        s.created_at AS "createdAt",
        s.tests_completed AS "testsCompleted",
        s.avg_pct AS "avgPct",
        s.best_pct AS "bestPct",
        s.last_submitted_at AS "lastSubmittedAt"
      FROM scored_students s
      WHERE 1 = 1 ${bandClause}
      ${orderClause}
      LIMIT ${opts.pageSize} OFFSET ${offset}`,
  ]);

  const st = statsRows[0] ?? {
    allCount: 0,
    lt40: 0,
    b40to75: 0,
    gt75: 0,
    p100: 0,
    none: 0,
    filteredTotal: 0,
    withAttempts: 0,
    groupAvg: null,
    passedCount: 0,
  };

  return {
    items: rawRows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      rollNo: r.rollNo,
      year: r.year,
      batch: r.batch,
      hasDob: r.dobHash !== MISSING_DOB_HASH,
      hasPassword: Boolean(r.passwordHash),
      createdAt: r.createdAt.toISOString(),
      testsCompleted: r.testsCompleted,
      avgPct: r.avgPct,
      bestPct: r.bestPct,
      lastSubmittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
    })),
    total: st.filteredTotal,
    page: opts.page,
    bandCounts: {
      all: st.allCount,
      lt40: st.lt40,
      b40to75: st.b40to75,
      gt75: st.gt75,
      p100: st.p100,
      none: st.none,
    },
    summary: {
      matched: st.filteredTotal,
      withAttempts: st.withAttempts,
      avgPct: st.groupAvg,
      passRate: st.withAttempts > 0 ? Math.round((st.passedCount / st.withAttempts) * 1000) / 10 : null,
      perfectCount: st.p100,
    },
  };
}

export async function queryAllFilteredStudentRows(opts: Omit<StudentPerformanceQuery, "page" | "pageSize">): Promise<StudentPerformanceRow[]> {
  const cte = buildCte(opts.adminId, opts.q, opts.year, opts.batch, opts.testId);
  const bandClause = buildBandClause(opts.band);
  const orderClause = buildOrderClause(opts.sort);

  const rawRows = await db.$queryRaw<
    Array<{
      id: string;
      email: string | null;
      name: string;
      rollNo: string | null;
      year: number | null;
      batch: string | null;
      dobHash: string;
      passwordHash: string | null;
      createdAt: Date;
      testsCompleted: number;
      avgPct: number | null;
      bestPct: number | null;
      lastSubmittedAt: Date | null;
    }>
  >`
    ${cte}
    SELECT
      s.id,
      s.email,
      s.name,
      s.roll_no AS "rollNo",
      s.year,
      s.batch,
      s.dob_hash AS "dobHash",
      s.password_hash AS "passwordHash",
      s.created_at AS "createdAt",
      s.tests_completed AS "testsCompleted",
      s.avg_pct AS "avgPct",
      s.best_pct AS "bestPct",
      s.last_submitted_at AS "lastSubmittedAt"
    FROM scored_students s
    WHERE 1 = 1 ${bandClause}
    ${orderClause}
    LIMIT 5000`;

  return rawRows.map((r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    rollNo: r.rollNo,
    year: r.year,
    batch: r.batch,
    hasDob: r.dobHash !== MISSING_DOB_HASH,
    hasPassword: Boolean(r.passwordHash),
    createdAt: r.createdAt.toISOString(),
    testsCompleted: r.testsCompleted,
    avgPct: r.avgPct,
    bestPct: r.bestPct,
    lastSubmittedAt: r.lastSubmittedAt ? r.lastSubmittedAt.toISOString() : null,
  }));
}

export async function loadStudentPerformanceDetail(studentId: string, adminId: string) {
  const student = await db.student.findFirst({
    where: { id: studentId, adminId },
    select: { id: true, name: true, email: true, rollNo: true, year: true, batch: true, dobHash: true, passwordHash: true, createdAt: true },
  });
  if (!student) return null;

  const yearScope = student.year != null ? [{ assignYear: null }, { assignYear: student.year }] : [{ assignYear: null }];
  const [tests, attempts] = await Promise.all([
    db.test.findMany({
      where: {
        adminId,
        OR: [
          { attempts: { some: { studentId } } },
          { assignments: { some: { studentId } } },
          { status: "PUBLISHED", assignAll: true, OR: yearScope },
          ...(student.batch ? [{ status: "PUBLISHED" as const, assignBatches: { has: student.batch }, OR: yearScope }] : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        status: true,
        durationMin: true,
        totalMarks: true,
        startAt: true,
        endAt: true,
        createdAt: true,
        _count: { select: { questions: true } },
      },
    }),
    db.attempt.findMany({
      where: { studentId },
      select: {
        id: true,
        testId: true,
        status: true,
        score: true,
        startedAt: true,
        submittedAt: true,
        violationCount: true,
        terminationReason: true,
      },
    }),
  ]);

  const byTest = new Map(attempts.map((a) => [a.testId, a]));
  const items = tests.map((t) => {
    const a = byTest.get(t.id);
    const pct =
      a && a.status !== "IN_PROGRESS" && t.totalMarks > 0
        ? Math.round(Math.min(100, Math.max(0, ((a.score ?? 0) / t.totalMarks) * 100)) * 10) / 10
        : null;
    const timeTakenSec =
      a?.submittedAt ? Math.max(0, Math.round((a.submittedAt.getTime() - a.startedAt.getTime()) / 1000)) : null;

    return {
      testId: t.id,
      title: t.title,
      testStatus: t.status,
      durationMin: t.durationMin,
      questionCount: t._count.questions,
      totalMarks: t.totalMarks,
      attemptId: a?.id ?? null,
      attemptStatus: a?.status ?? "NOT_ATTEMPTED",
      score: a && a.status !== "IN_PROGRESS" ? a.score ?? 0 : null,
      percentage: pct,
      timeTakenSec,
      startedAt: a?.startedAt.toISOString() ?? null,
      submittedAt: a?.submittedAt?.toISOString() ?? null,
      violationCount: a?.violationCount ?? 0,
      terminationReason: a?.terminationReason ?? null,
    };
  });

  const finished = items.filter((i) => i.percentage !== null);
  const avgPct =
    finished.length > 0 ? Math.round((finished.reduce((s, x) => s + (x.percentage ?? 0), 0) / finished.length) * 10) / 10 : null;
  const bestPct = finished.length > 0 ? Math.max(...finished.map((x) => x.percentage ?? 0)) : null;
  const perfectCount = finished.filter((x) => (x.percentage ?? 0) >= 100).length;

  return {
    student: {
      id: student.id,
      name: student.name,
      email: student.email,
      rollNo: student.rollNo,
      year: student.year,
      batch: student.batch,
      hasDob: student.dobHash !== MISSING_DOB_HASH,
      hasPassword: Boolean(student.passwordHash),
      createdAt: student.createdAt.toISOString(),
    },
    stats: {
      assignedCount: items.length,
      completedCount: finished.length,
      inProgressCount: items.filter((i) => i.attemptStatus === "IN_PROGRESS").length,
      notAttemptedCount: items.filter((i) => i.attemptStatus === "NOT_ATTEMPTED").length,
      avgPct,
      bestPct,
      perfectCount,
    },
    tests: items,
  };
}
