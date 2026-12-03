import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { env, envInt } from "@/lib/env";
import { handleError } from "@/lib/auth";
import { clientIp, parseJson } from "@/lib/http";
import { hit, reset } from "@/lib/rate-limit";
import { memHit } from "@/lib/mem-limit";
import { MISSING_DOB_HASH, hashDob, normalizeDob, safeEqual } from "@/lib/crypto";
import { createSession } from "@/lib/session";
import { verifyTurnstile } from "@/lib/turnstile";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const schema = z.union([
  z.strictObject({ email: z.email().max(254), dob: z.string().max(10), turnstile: z.string().max(2048).optional() }),
  z.strictObject({ email: z.email().max(254), rollNo: z.string().min(1).max(40), turnstile: z.string().max(2048).optional() }),
]);

const FAIL = () => NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
const WINDOW = envInt("LOGIN_WINDOW_MS", 15 * 60_000, 1000);
// Many students can share one public IP (a lab or campus network), so this is generous. The per-email
// limit below is the real brute-force guard. Tune with LOGIN_IP_LIMIT.
const IP_LIMIT = envInt("LOGIN_IP_LIMIT", 3000, 30);
const EMAIL_LIMIT = envInt("LOGIN_EMAIL_LIMIT", 5, 1);

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const body = await parseJson(req, schema);
    const email = body.email.trim().toLowerCase();

    // Use in-memory IP check so 1000 students behind one campus NAT IP do not lock a single DB row;
    // per-email brute-force protection stays in Postgres across all instances.
    if (!memHit(`stu:ip:${ip}`, IP_LIMIT, WINDOW)) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }
    const byEmail = await hit(`stu:email:${email}`, { limit: EMAIL_LIMIT, windowMs: WINDOW, lockMs: WINDOW });
    if (!byEmail.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(byEmail.retryAfterSec) } },
      );
    }

    if (!(await verifyTurnstile(body.turnstile, ip))) {
      return NextResponse.json({ error: "Verification failed" }, { status: 400 });
    }

    const student = await db.student.findUnique({ where: { email } });
    const pepper = env().DOB_PEPPER;
    let ok = false;

    if ("dob" in body) {
      const dob = normalizeDob(body.dob);
      // Always compute a hash so timing does not reveal whether the email exists.
      const candidate = hashDob(dob ?? "invalid", pepper);
      ok = !!student && !!dob && student.dobHash !== MISSING_DOB_HASH && safeEqual(candidate, student.dobHash);
    } else {
      const stored = student?.rollNo ?? "\u0000none";
      ok = !!student && !!student.rollNo && safeEqual(body.rollNo.trim().toLowerCase(), stored.toLowerCase());
    }

    if (!ok || !student) {
      await audit("anonymous", "student.login.failed");
      return FAIL();
    }

    if (byEmail.count && byEmail.count > 1) await reset(`stu:email:${email}`);
    await createSession("STUDENT", student.id);
    await audit(`student:${student.id}`, "student.login.ok");
    return NextResponse.json({ ok: true, name: student.name });
  } catch (e) {
    return handleError(e);
  }
}
