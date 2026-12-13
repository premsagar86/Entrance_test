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
import { getPublicBatches, noteBatchCached } from "../lib/batch-cache.js";
// Turnstile verification disabled for slow/restricted networks (kept commented so it can be re-enabled easily):
// import { verifyTurnstile } from "../lib/turnstile.js";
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
  batch: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(128).optional(),
  dob: z.string().max(10).optional(),
  turnstile: z.string().max(2048).optional(),
});

const studentLoginSchema = z.union([
  z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(128), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), dob: z.string().max(10), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), rollNo: z.string().min(1).max(40), turnstile: z.string().max(2048).optional() }),
]);

const adminLoginSchema = z.strictObject({
  email: z.email().max(254),
  phone: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone"),
  turnstile: z.string().max(2048).optional(),
});

function detectUniqueConflict(err: unknown): "email" | "rollNo" | null {
  const e = err as { code?: string; message?: string; meta?: { code?: string; message?: string; target?: string[] } };
  const rawCode = e?.meta?.code ?? e?.code;
  if (rawCode !== "23505" && rawCode !== "P2002" && rawCode !== "P2010") return null;
  const text = `${e?.meta?.message ?? ""} ${e?.message ?? ""} ${(e?.meta?.target ?? []).join(",")}`.toLowerCase();
  if (text.includes("roll_no") || text.includes("rollno")) return "rollNo";
  if (text.includes("email") || rawCode === "P2002" || text.includes("23505")) return "email";
  return null;
}

authRouter.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // Turnstile disabled for slow/restricted networks:
  // const secret = process.env.TURNSTILE_SECRET?.trim();
  // const siteKey = secret ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "" : "";
  return res.json({ turnstileSiteKey: "" });
});

authRouter.get(
  "/batches",
  route(async (_req, res) => {
    const items = await getPublicBatches();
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
        const a = await db.admin.findUnique({ where: { id: admin.userId }, select: { name: true, email: true } });
        if (a) return res.json({ role: "ADMIN", ...a });
      }
    }
    if (requested !== "ADMIN") {
      const student = await getSession(req, "STUDENT");
      if (student) {
        const s = await db.student.findUnique({
          where: { id: student.userId },
          select: { name: true, email: true, rollNo: true, batch: true },
        });
        if (s) return res.json({ role: "STUDENT", ...s });
      }
    }
    return res.status(401).json({ error: "Unauthorized" });
  }),
);

/**
 * Self-service student signup (students only; never admin).
 * Hashes password before touching Postgres and inserts student + session in one atomic CTE.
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

    let dobHash = MISSING_DOB_HASH;
    if (body.dob !== undefined && body.dob.trim()) {
      const dob = normalizeDob(body.dob);
      if (!dob) return res.status(400).json({ error: "Invalid date of birth" });
      dobHash = hashDob(dob, env().DOB_PEPPER);
    }

    // Only hash an explicit password when supplied; by default rollNo acts as the student login credential.
    const passwordHash = body.password ? await hashPassword(body.password) : null;
    const studentId = randomUUID();
    const token = randomToken(32);
    const idHash = sha256(token);
    const times = buildSessionTimes("STUDENT");

    let created: { id: string; name: string; email: string; rollNo: string | null; batch: string | null } | undefined;
    try {
      const rows = await db.$queryRaw<
        Array<{ id: string; name: string; email: string; rollNo: string | null; batch: string | null }>
      >`
        WITH new_stu AS (
          INSERT INTO students (id, email, roll_no, name, dob_hash, password_hash, batch, "createdAt")
          VALUES (${studentId}, ${email}, ${rollNo}, ${body.name.trim()}, ${dobHash}, ${passwordHash}, ${batch}, now())
          RETURNING id, name, email, roll_no AS "rollNo", batch
        ),
        new_sess AS (
          INSERT INTO sessions (id_hash, user_type, user_id, expires_at, absolute_expires_at)
          SELECT ${idHash}, 'STUDENT'::"UserType", id, ${times.expiresAt}, ${times.absoluteExpiresAt}
          FROM new_stu
        )
        SELECT id, name, email, "rollNo", batch FROM new_stu`;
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

    noteBatchCached(batch);
    attachSessionCookie(res, "STUDENT", created.id, idHash, token, times);
    void audit(`student:${created.id}`, "student.signup.ok");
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

    // if (!(await verifyTurnstile(body.turnstile, ip))) {
    //   return res.status(400).json({ error: "Verification failed" });
    // }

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
      const stored = student?.rollNo ?? "\u0000none";
      ok = !!student && !!student.rollNo && safeEqual(body.rollNo.trim().toLowerCase(), stored.toLowerCase());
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
    // if (!(await verifyTurnstile(body.turnstile, ip))) {
    //   return res.status(400).json({ error: "Verification failed" });
    // }

    const admin = await db.admin.findUnique({ where: { email } });
    const stored = (admin ? normalizePhone(admin.phone) : null) ?? "0".repeat(15);
    const given = normalizePhone(body.phone) ?? "";
    const phoneOk = safeEqual(stored, given);

    if (!admin || !phoneOk) {
      void audit(admin ? `admin:${admin.id}` : "anonymous", "admin.login.failed");
      return res.status(401).json({ error: "Invalid email or phone number" });
    }

    await createSession(res, "ADMIN", admin.id);
    void audit(`admin:${admin.id}`, "admin.login.ok");
    return res.json({ ok: true, name: admin.name });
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
