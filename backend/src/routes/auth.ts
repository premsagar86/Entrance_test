import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { env, envInt } from "../lib/env.js";
import { assertSameOrigin } from "../lib/auth.js";
import { clientIp, parseJson, route } from "../lib/http.js";
import { hit } from "../lib/rate-limit.js";
import { memClearKey, memHit, memRetryAfterSec } from "../lib/mem-limit.js";
import {
  MISSING_DOB_HASH,
  hashDob,
  hashPassword,
  normalizeDob,
  randomToken,
  safeEqual,
  sha256,
  verifyPassword,
} from "../lib/crypto.js";
import { normalizePhone } from "../lib/phone.js";
import { attachSessionCookie, buildSessionTimes, createSession, destroySession, getSession } from "../lib/session.js";
import { getPublicBatches, getPublicColleges, noteBatchCached } from "../lib/batch-cache.js";
import { audit } from "../lib/audit.js";

export const authRouter = Router();

const WINDOW = envInt("LOGIN_WINDOW_MS", 15 * 60_000, 1000);
const IP_LIMIT = envInt("LOGIN_IP_LIMIT", 3000, 30);
const SIGNUP_IP_LIMIT = envInt("SIGNUP_IP_LIMIT", 3000, 30);
const EMAIL_LIMIT = envInt("LOGIN_EMAIL_LIMIT", 5, 1);
const ADMIN_IP_LIMIT = envInt("ADMIN_LOGIN_IP_LIMIT", 10, 1);
const ADMIN_EMAIL_LIMIT = envInt("ADMIN_LOGIN_EMAIL_LIMIT", 5, 1);

const studentSignupSchema = z.strictObject({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  rollNo: z.string().trim().min(1).max(40),
  year: z.coerce.number().int().min(1).max(4).optional(),
  batch: z.string().trim().min(1).max(60),
  inviteCode: z.string().trim().min(1).max(40).optional(),
  adminId: z.string().trim().min(1).max(40).optional(),
  password: z.string().min(8).max(128).optional(),
  dob: z.string().max(10).optional(),
  turnstile: z.string().max(2048).optional(),
});

const studentLoginSchema = z.union([
  z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(128), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), dob: z.string().max(10), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), rollNo: z.string().min(1).max(40), turnstile: z.string().max(2048).optional() }),
]);

const adminLoginSchema = z
  .strictObject({
    email: z.email().max(254),
    phone: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone number").optional(),
    password: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone number").optional(),
    turnstile: z.string().max(2048).optional(),
  })
  .refine((v) => Boolean(v.phone ?? v.password), "Phone number is required");

function detectUniqueConflict(err: unknown): "email" | "rollNo" | null {
  const e = err as { code?: string; message?: string; meta?: { code?: string; message?: string; target?: string[] } };
  const rawCode = e?.meta?.code ?? e?.code;
  if (rawCode !== "23505" && rawCode !== "P2002" && rawCode !== "P2010") return null;
  const text = `${e?.meta?.message ?? ""} ${e?.message ?? ""} ${(e?.meta?.target ?? []).join(",")}`.toLowerCase();
  if (text.includes("roll_no") || text.includes("rollno")) return "rollNo";
  if (text.includes("email") || rawCode === "P2002" || text.includes("23505")) return "email";
  return null;
}

async function resolveTargetAdmin(opts: { inviteCode?: string; adminId?: string }): Promise<string | null> {
  const colleges = await getPublicColleges();
  if (opts.adminId) {
    return colleges.find((c) => c.id === opts.adminId)?.id ?? null;
  }
  if (opts.inviteCode) {
    const code = opts.inviteCode.trim().toUpperCase();
    return colleges.find((c) => c.inviteCode.toUpperCase() === code)?.id ?? null;
  }
  // When only one active college admin exists, allow seamless signup without forcing code selection.
  if (colleges.length === 1) return colleges[0].id;
  return null;
}

authRouter.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.json({ turnstileSiteKey: "" });
});

authRouter.get(
  "/colleges",
  route(async (_req, res) => {
    const items = await getPublicColleges();
    res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");
    return res.json({ items });
  }),
);

authRouter.get(
  "/batches",
  route(async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    const adminIdParam = typeof req.query.adminId === "string" ? req.query.adminId.trim() : "";
    const resolvedId = await resolveTargetAdmin({
      ...(code ? { inviteCode: code } : {}),
      ...(adminIdParam ? { adminId: adminIdParam } : {}),
    });
    const items = await getPublicBatches(resolvedId ?? undefined);
    res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");
    return res.json({ items });
  }),
);

authRouter.get(
  "/me",
  route(async (req, res) => {
    const requested = req.query.role === "ADMIN" || req.query.role === "STUDENT" ? req.query.role : null;
    if (requested !== "STUDENT") {
      const admin = await getSession(req, "ADMIN");
      if (admin) {
        const a = await db.admin.findUnique({
          where: { id: admin.userId },
          select: { name: true, email: true, role: true, college: true, inviteCode: true, isActive: true },
        });
        if (a && a.isActive) {
          return res.json({ role: a.role, name: a.name, email: a.email, college: a.college, inviteCode: a.inviteCode });
        }
      }
    }
    if (requested !== "ADMIN") {
      const student = await getSession(req, "STUDENT");
      if (student) {
        const s = await db.student.findUnique({
          where: { id: student.userId },
          select: { name: true, email: true, rollNo: true, batch: true, admin: { select: { college: true } } },
        });
        if (s) {
          return res.json({ role: "STUDENT", name: s.name, email: s.email, rollNo: s.rollNo, batch: s.batch, college: s.admin.college });
        }
      }
    }
    return res.status(401).json({ error: "Unauthorized" });
  }),
);

/**
 * Self-service student signup (students only; linked strictly to one College Admin).
 * Inserts student + session in one atomic CTE.
 */
authRouter.post(
  "/student/signup",
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseJson(req, studentSignupSchema);
    const email = body.email.trim().toLowerCase();
    const rollNo = body.rollNo.trim();
    const batch = body.batch.trim();

    if (!memHit(`stu:signup:ip:${ip}`, SIGNUP_IP_LIMIT, WINDOW) || !memHit(`stu:signup:email:${email}`, 10, WINDOW)) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ error: "Too many signup attempts. Please wait a moment and try again." });
    }

    const targetAdminId = await resolveTargetAdmin({
      inviteCode: body.inviteCode,
      adminId: body.adminId,
    });
    if (!targetAdminId) {
      return res.status(400).json({ error: "Please select a valid college or institute code." });
    }

    let dobHash = MISSING_DOB_HASH;
    if (body.dob !== undefined && body.dob.trim()) {
      const dob = normalizeDob(body.dob);
      if (!dob) return res.status(400).json({ error: "Invalid date of birth" });
      dobHash = hashDob(dob, env().DOB_PEPPER);
    }

    // Student password is always hashed into DB: custom password if supplied, else normalized rollNo.
    const rawPassword = body.password?.trim() || rollNo.toLowerCase();
    const passwordHash = await hashPassword(rawPassword);
    const year = body.year ?? null;
    const studentId = randomUUID();
    const token = randomToken(32);
    const idHash = sha256(token);
    const times = buildSessionTimes("STUDENT");

    let created: { id: string; name: string; email: string; rollNo: string | null; year: number | null; batch: string | null } | undefined;
    try {
      const rows = await db.$queryRaw<
        Array<{ id: string; name: string; email: string; rollNo: string | null; year: number | null; batch: string | null }>
      >`
        WITH new_stu AS (
          INSERT INTO students (id, admin_id, email, roll_no, name, dob_hash, password_hash, year, batch, "createdAt")
          VALUES (${studentId}, ${targetAdminId}, ${email}, ${rollNo}, ${body.name.trim()}, ${dobHash}, ${passwordHash}, ${year}, ${batch}, now())
          RETURNING id, name, email, roll_no AS "rollNo", year, batch
        ),
        new_sess AS (
          INSERT INTO sessions (id_hash, user_type, user_id, expires_at, absolute_expires_at)
          SELECT ${idHash}, 'STUDENT'::"UserType", id, ${times.expiresAt}, ${times.absoluteExpiresAt}
          FROM new_stu
        )
        SELECT id, name, email, "rollNo", year, batch FROM new_stu`;
      created = rows[0];
    } catch (e) {
      const conflict = detectUniqueConflict(e);
      if (conflict === "rollNo") {
        return res.status(409).json({ error: "This roll number is already registered. Please sign in." });
      }
      if (conflict === "email") {
        return res.status(409).json({ error: "An account with this email already exists. Please sign in." });
      }
      throw e;
    }

    if (!created) throw new Error("Signup did not return student record");

    noteBatchCached(targetAdminId, batch);
    attachSessionCookie(res, "STUDENT", created.id, idHash, token, times);
    void audit(`student:${created.id}`, "student.signup.ok", { adminId: targetAdminId });
    return res.status(201).json({
      ok: true,
      name: created.name,
      email: created.email,
      rollNo: created.rollNo,
      batch: created.batch,
    });
  }),
);

authRouter.post(
  "/student/login",
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseJson(req, studentLoginSchema);
    const email = body.email.trim().toLowerCase();

    if (!memHit(`stu:ip:${ip}`, IP_LIMIT, WINDOW)) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }
    const retrySec = memRetryAfterSec(`stu:fail:${email}`, EMAIL_LIMIT);
    if (retrySec > 0) {
      res.setHeader("Retry-After", String(retrySec));
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }

    const student = await db.student.findUnique({ where: { email } });
    let ok = false;

    if ("password" in body) {
      ok = !!student && !!student.passwordHash && (await verifyPassword(body.password, student.passwordHash));
    } else if ("dob" in body) {
      const pepper = env().DOB_PEPPER;
      const dob = normalizeDob(body.dob);
      const candidate = hashDob(dob ?? "invalid", pepper);
      ok = !!student && !!dob && student.dobHash !== MISSING_DOB_HASH && safeEqual(candidate, student.dobHash);
    } else {
      const normalizedRoll = body.rollNo.trim().toLowerCase();
      if (student?.passwordHash) {
        ok = await verifyPassword(normalizedRoll, student.passwordHash);
      } else {
        const stored = student?.rollNo ?? "\u0000none";
        ok = !!student && !!student.rollNo && safeEqual(normalizedRoll, stored.toLowerCase());
      }
    }

    if (!ok || !student) {
      memHit(`stu:fail:${email}`, EMAIL_LIMIT, WINDOW);
      void audit("anonymous", "student.login.failed");
      return res.status(401).json({ error: "Invalid credentials" });
    }

    memClearKey(`stu:fail:${email}`);
    await createSession(res, "STUDENT", student.id);
    void audit(`student:${student.id}`, "student.login.ok");
    return res.json({ ok: true, name: student.name });
  }),
);

authRouter.post(
  "/admin/login",
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseJson(req, adminLoginSchema);
    const email = body.email.trim().toLowerCase();

    const a = await hit(`adm:login:ip:${ip}`, { limit: ADMIN_IP_LIMIT, windowMs: 15 * 60_000 });
    const b = await hit(`adm:login:email:${email}`, { limit: ADMIN_EMAIL_LIMIT, windowMs: 10 * 60_000, lockMs: 10 * 60_000 });
    if (!a.allowed || !b.allowed) {
      return res.status(429).json({ error: "Too many attempts. Please wait and try again." });
    }

    const givenPhone = normalizePhone(body.phone ?? body.password ?? "") ?? "";
    const admin = await db.admin.findUnique({ where: { email } });
    let credOk = false;
    if (admin?.passwordHash) {
      credOk = !!givenPhone && (await verifyPassword(givenPhone, admin.passwordHash));
    } else {
      const stored = (admin?.phone ? normalizePhone(admin.phone) : null) ?? "0".repeat(15);
      credOk = !!admin && !!givenPhone && safeEqual(stored, givenPhone);
    }

    if (!admin || !credOk) {
      void audit(admin ? `admin:${admin.id}` : "anonymous", "admin.login.failed");
      return res.status(401).json({ error: "Invalid email or phone number" });
    }
    if (!admin.isActive) {
      void audit(`admin:${admin.id}`, "admin.login.suspended");
      return res.status(403).json({ error: "This admin account is currently suspended. Contact the Super Admin." });
    }

    await createSession(res, "ADMIN", admin.id);
    void audit(`admin:${admin.id}`, "admin.login.ok", { role: admin.role });
    return res.json({ ok: true, name: admin.name, role: admin.role, college: admin.college });
  }),
);

authRouter.post(
  "/logout",
  route(async (req, res) => {
    assertSameOrigin(req);
    await destroySession(req, res, "STUDENT");
    await destroySession(req, res, "ADMIN");
    return res.json({ ok: true });
  }),
);
