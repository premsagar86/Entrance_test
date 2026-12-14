import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db.js";

export type AdminStatusFilter = "all" | "active" | "suspended";
export type AdminSortKey = "attempts" | "students" | "tests" | "recent";

export function normalizeAdminSort(raw: unknown): AdminSortKey {
  if (raw === "students" || raw === "tests" || raw === "recent") return raw;
  return "attempts";
}

export function normalizeAdminStatus(raw: unknown): AdminStatusFilter {
  if (raw === "active" || raw === "suspended") return raw;
  return "all";
}

export function generateInviteCode(college: string): string {
  const prefix =
    college
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 4) || "COL";
  const suffix = randomBytes(3).toString("hex").slice(0, 4).toUpperCase();
  return `${prefix}-${suffix}`;
}

export interface SuperAdminRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  college: string;
  inviteCode: string;
  isActive: boolean;
  createdAt: string;
  studentCount: number;
  testCount: number;
  publishedTestCount: number;
  attemptCount: number;
  inProgressCount: number;
}

export interface SuperAdminDashboardData {
  stats: {
    totalAdmins: number;
    activeAdmins: number;
    suspendedAdmins: number;
    totalStudents: number;
    totalTests: number;
    publishedTests: number;
    totalAttempts: number;
    inProgressAttempts: number;
  };
  admins: SuperAdminRow[];
}

export async function loadSuperAdminDashboard(opts: {
  q: string;
  status: AdminStatusFilter;
  sort: AdminSortKey;
}): Promise<SuperAdminDashboardData> {
  const needle = `%${opts.q.trim()}%`;
  const hasQ = opts.q.trim().length > 0;

  const statusClause =
    opts.status === "active"
      ? Prisma.sql`AND a.is_active = true`
      : opts.status === "suspended"
        ? Prisma.sql`AND a.is_active = false`
        : Prisma.sql``;

  const orderClause =
    opts.sort === "students"
      ? Prisma.sql`ORDER BY "studentCount" DESC, "attemptCount" DESC, LOWER(a.college) ASC`
      : opts.sort === "tests"
        ? Prisma.sql`ORDER BY "testCount" DESC, "attemptCount" DESC, LOWER(a.college) ASC`
        : opts.sort === "recent"
          ? Prisma.sql`ORDER BY a."createdAt" DESC`
          : Prisma.sql`ORDER BY "attemptCount" DESC, "studentCount" DESC, a."createdAt" DESC`;

  const [globalRows, adminRows] = await Promise.all([
    db.$queryRaw<
      Array<{
        totalAdmins: number;
        activeAdmins: number;
        suspendedAdmins: number;
        totalStudents: number;
        totalTests: number;
        publishedTests: number;
        totalAttempts: number;
        inProgressAttempts: number;
      }>
    >`
      SELECT
        (SELECT COUNT(*)::int FROM admins WHERE role = 'ADMIN') AS "totalAdmins",
        (SELECT COUNT(*)::int FROM admins WHERE role = 'ADMIN' AND is_active = true) AS "activeAdmins",
        (SELECT COUNT(*)::int FROM admins WHERE role = 'ADMIN' AND is_active = false) AS "suspendedAdmins",
        (SELECT COUNT(*)::int FROM students) AS "totalStudents",
        (SELECT COUNT(*)::int FROM tests) AS "totalTests",
        (SELECT COUNT(*)::int FROM tests WHERE status = 'PUBLISHED') AS "publishedTests",
        (SELECT COUNT(*)::int FROM attempts WHERE status <> 'IN_PROGRESS') AS "totalAttempts",
        (SELECT COUNT(*)::int FROM attempts WHERE status = 'IN_PROGRESS') AS "inProgressAttempts"`,
    db.$queryRaw<
      Array<{
        id: string;
        name: string;
        email: string;
        phone: string | null;
        college: string;
        inviteCode: string;
        isActive: boolean;
        createdAt: Date;
        studentCount: number;
        testCount: number;
        publishedTestCount: number;
        attemptCount: number;
        inProgressCount: number;
      }>
    >`
      WITH stu_counts AS (
        SELECT admin_id, COUNT(*)::int AS cnt
        FROM students
        GROUP BY admin_id
      ),
      test_counts AS (
        SELECT
          admin_id,
          COUNT(*)::int AS total_cnt,
          COUNT(*) FILTER (WHERE status = 'PUBLISHED')::int AS pub_cnt
        FROM tests
        GROUP BY admin_id
      ),
      att_counts AS (
        SELECT
          t.admin_id,
          COUNT(*) FILTER (WHERE att.status <> 'IN_PROGRESS')::int AS done_cnt,
          COUNT(*) FILTER (WHERE att.status = 'IN_PROGRESS')::int AS live_cnt
        FROM attempts att
        JOIN tests t ON t.id = att.test_id
        GROUP BY t.admin_id
      )
      SELECT
        a.id,
        a.name,
        a.email,
        a.phone,
        a.college,
        a.invite_code AS "inviteCode",
        a.is_active AS "isActive",
        a."createdAt" AS "createdAt",
        COALESCE(sc.cnt, 0)::int AS "studentCount",
        COALESCE(tc.total_cnt, 0)::int AS "testCount",
        COALESCE(tc.pub_cnt, 0)::int AS "publishedTestCount",
        COALESCE(ac.done_cnt, 0)::int AS "attemptCount",
        COALESCE(ac.live_cnt, 0)::int AS "inProgressCount"
      FROM admins a
      LEFT JOIN stu_counts sc ON sc.admin_id = a.id
      LEFT JOIN test_counts tc ON tc.admin_id = a.id
      LEFT JOIN att_counts ac ON ac.admin_id = a.id
      WHERE a.role = 'ADMIN'
        ${statusClause}
        ${hasQ ? Prisma.sql`AND (a.college ILIKE ${needle} OR a.name ILIKE ${needle} OR a.email ILIKE ${needle} OR a.phone ILIKE ${needle} OR a.invite_code ILIKE ${needle})` : Prisma.sql``}
      ${orderClause}`,
  ]);

  const stats = globalRows[0] ?? {
    totalAdmins: 0,
    activeAdmins: 0,
    suspendedAdmins: 0,
    totalStudents: 0,
    totalTests: 0,
    publishedTests: 0,
    totalAttempts: 0,
    inProgressAttempts: 0,
  };

  return {
    stats,
    admins: adminRows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function loadAdminTestsSummary(adminId: string) {
  const admin = await db.admin.findFirst({
    where: { id: adminId, role: "ADMIN" },
    select: { id: true, name: true, college: true, email: true },
  });
  if (!admin) return null;

  const tests = await db.test.findMany({
    where: { adminId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      title: true,
      status: true,
      durationMin: true,
      totalMarks: true,
      assignAll: true,
      assignBatches: true,
      createdAt: true,
      _count: { select: { questions: true, assignments: true, attempts: true } },
    },
  });

  const finishedCounts = tests.length
    ? await db.attempt.groupBy({
        by: ["testId", "status"],
        where: { testId: { in: tests.map((t) => t.id) } },
        _count: { _all: true },
      })
    : [];

  const countsByTest = new Map<string, { taken: number; live: number }>();
  for (const row of finishedCounts) {
    const cur = countsByTest.get(row.testId) ?? { taken: 0, live: 0 };
    if (row.status === "IN_PROGRESS") cur.live += row._count._all;
    else cur.taken += row._count._all;
    countsByTest.set(row.testId, cur);
  }

  return {
    admin,
    tests: tests.map((t) => {
      const c = countsByTest.get(t.id) ?? { taken: 0, live: 0 };
      return {
        id: t.id,
        title: t.title,
        status: t.status,
        durationMin: t.durationMin,
        totalMarks: t.totalMarks,
        assignAll: t.assignAll,
        assignBatches: t.assignBatches,
        questionCount: t._count.questions,
        assignedCount: t._count.assignments,
        attemptsTaken: c.taken,
        attemptsLive: c.live,
        createdAt: t.createdAt.toISOString(),
      };
    }),
  };
}
