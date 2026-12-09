import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db.js";
import { env, envInt } from "../lib/env.js";
import { assertSameOrigin } from "../lib/auth.js";
import { clientIp, parseJson, route } from "../lib/http.js";
import { hit, reset } from "../lib/rate-limit.js";
import { memHit } from "../lib/mem-limit.js";
import { MISSING_DOB_HASH, hashDob, normalizeDob, safeEqual } from "../lib/crypto.js";
import { normalizePhone } from "../lib/phone.js";
import { createSession, destroySession, getSession } from "../lib/session.js";
// Turnstile verification disabled for slow/restricted networks (kept commented so it can be re-enabled easily):
// import { verifyTurnstile } from "../lib/turnstile.js";
import { audit } from "../lib/audit.js";

export const authRouter = Router();

const WINDOW = envInt("LOGIN_WINDOW_MS", 15 * 60_000, 1000);
const IP_LIMIT = envInt("LOGIN_IP_LIMIT", 3000, 30);
const EMAIL_LIMIT = envInt("LOGIN_EMAIL_LIMIT", 5, 1);
const ADMIN_IP_LIMIT = envInt("ADMIN_LOGIN_IP_LIMIT", 10, 1);
const ADMIN_EMAIL_LIMIT = envInt("ADMIN_LOGIN_EMAIL_LIMIT", 5, 1);

const studentLoginSchema = z.union([
  z.strictObject({ email: z.email().max(254), dob: z.string().max(10), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), rollNo: z.string().min(1).max(40), turnstile: z.string().max(2048).optional() }),
]);

const adminLoginSchema = z.strictObject({
  email: z.email().max(254),
  phone: z.string().max(25).refine((p) => normalizePhone(p) !== null, "Invalid phone"),
  turnstile: z.string().max(2048).optional(),
});

authRouter.get("/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  // Turnstile disabled for slow/restricted networks:
  // const secret = process.env.TURNSTILE_SECRET?.trim();
  // const siteKey = secret ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "" : "";
  return res.json({ turnstileSiteKey: "" });
});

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
    const byEmail = await hit(`stu:email:${email}`, { limit: EMAIL_LIMIT, windowMs: WINDOW, lockMs: WINDOW });
    if (!byEmail.allowed) {
      res.setHeader("Retry-After", String(byEmail.retryAfterSec));
      return res.status(429).json({ error: "Too many attempts. Try again later." });
    }

    // if (!(await verifyTurnstile(body.turnstile, ip))) {
    //   return res.status(400).json({ error: "Verification failed" });
    // }

    const student = await db.student.findUnique({ where: { email } });
    const pepper = env().DOB_PEPPER;
    let ok = false;

    if ("dob" in body) {
      const dob = normalizeDob(body.dob);
      const candidate = hashDob(dob ?? "invalid", pepper);
      ok = !!student && !!dob && student.dobHash !== MISSING_DOB_HASH && safeEqual(candidate, student.dobHash);
    } else {
      const stored = student?.rollNo ?? "\u0000none";
      ok = !!student && !!student.rollNo && safeEqual(body.rollNo.trim().toLowerCase(), stored.toLowerCase());
    }

    if (!ok || !student) {
      await audit("anonymous", "student.login.failed");
      return res.status(401).json({ error: "Invalid credentials" });
    }

    if (byEmail.count && byEmail.count > 1) await reset(`stu:email:${email}`);
    await createSession(res, "STUDENT", student.id);
    await audit(`student:${student.id}`, "student.login.ok");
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
      await audit(admin ? `admin:${admin.id}` : "anonymous", "admin.login.failed");
      return res.status(401).json({ error: "Invalid email or phone number" });
    }

    await createSession(res, "ADMIN", admin.id);
    await audit(`admin:${admin.id}`, "admin.login.ok");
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
