import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { envInt } from "../lib/env.js";
import { assertSameOrigin } from "../lib/auth.js";
import { clientIp, parseJson, route } from "../lib/http.js";
import { hit } from "../lib/rate-limit.js";
import { memClearKey, memHit, memRetryAfterSec } from "../lib/mem-limit.js";
import {
  safeEqual,
  verifyPassword,
} from "../lib/crypto.js";
import { normalizePhone } from "../lib/phone.js";
import { mergePresetBatches } from "../lib/batches.js";
import { findIdsByRollNo } from "../lib/roll-number.js";
import { matchesClass } from "../lib/student-section.js";
import { createSession, destroySession, getSession } from "../lib/session.js";
import { audit } from "../lib/audit.js";

export const authRouter = Router();

const WINDOW = envInt("LOGIN_WINDOW_MS", 15 * 60_000, 1000);
const IP_LIMIT = envInt("LOGIN_IP_LIMIT", 3000, 30);
const EMAIL_LIMIT = envInt("LOGIN_EMAIL_LIMIT", 5, 1);
const ADMIN_IP_LIMIT = envInt("ADMIN_LOGIN_IP_LIMIT", 10, 1);
const ADMIN_EMAIL_LIMIT = envInt("ADMIN_LOGIN_EMAIL_LIMIT", 5, 1);

const studentLoginSchema = z.strictObject({
  rollNo: z.string().trim().min(1).max(40),
  year: z.coerce.number().int().min(1).max(4),
  section: z.string().trim().min(1).max(60),
  turnstile: z.string().max(2048).optional(),
});

const adminLoginSchema = z
  .strictObject({
    email: z.email().max(254),
    phone: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone number").optional(),
    password: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone number").optional(),
    turnstile: z.string().max(2048).optional(),
  })
  .refine((v) => Boolean(v.phone ?? v.password), "Phone number is required");

authRouter.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.json({ turnstileSiteKey: "" });
});

// Options for the sign-in dropdown. Cached so an exam-time login rush does not query per visit.
let sectionsCache: { items: string[]; expiresAt: number } | null = null;

authRouter.get(
  "/sections",
  route(async (_req, res) => {
    if (!sectionsCache || sectionsCache.expiresAt <= Date.now()) {
      const groups = await db.student.groupBy({ by: ["batch"], where: { batch: { not: null } } });
      sectionsCache = { items: mergePresetBatches(groups.map((g) => g.batch ?? "")), expiresAt: Date.now() + 60_000 };
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json({ items: sectionsCache.items });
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

authRouter.post(
  "/student/login",
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseJson(req, studentLoginSchema);
    const rollNo = body.rollNo.trim().toUpperCase();
    const failKey = `stu:fail:${rollNo.toLowerCase()}`;

    if (!memHit(`stu:ip:${ip}`, IP_LIMIT, WINDOW)) {
      res.setHeader("Retry-After", "60");
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }
    const retrySec = memRetryAfterSec(failKey, EMAIL_LIMIT);
    if (retrySec > 0) {
      res.setHeader("Retry-After", String(retrySec));
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }

    let student = await db.student.findUnique({ where: { rollNo } });
    if (!student) {
      const ids = await findIdsByRollNo(rollNo);
      if (ids.length === 1) student = await db.student.findUnique({ where: { id: ids[0] } });
    }
    if (!student || !matchesClass(student, body.year, body.section)) {
      memHit(failKey, EMAIL_LIMIT, WINDOW);
      void audit("anonymous", "student.login.failed");
      return res.status(401).json({ error: "Invalid credentials" });
    }

    memClearKey(failKey);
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
