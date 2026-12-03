import { cookies } from "next/headers";
import type { UserType } from "@prisma/client";
import { db } from "./db";
import { randomToken, sha256 } from "./crypto";
import { AUTH_COOKIE_NAMES, envInt } from "./env";

const MIN = 60_000;

export const SESSION_POLICY = {
  // Admin & student idle/absolute session windows (minutes configured via env).
  ADMIN: {
    idleMs: envInt("ADMIN_SESSION_IDLE_MIN", 120, 1) * MIN,
    absoluteMs: envInt("ADMIN_SESSION_ABSOLUTE_MIN", 480, 1) * MIN,
  },
  STUDENT: {
    idleMs: envInt("STUDENT_SESSION_IDLE_MIN", 240, 1) * MIN,
    absoluteMs: envInt("STUDENT_SESSION_ABSOLUTE_MIN", 360, 1) * MIN,
  },
} as const;

export const COOKIE_NAMES: Record<UserType, string> = AUTH_COOKIE_NAMES;

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    expires,
  };
}

export async function createSession(userType: UserType, userId: string) {
  const policy = SESSION_POLICY[userType];
  const now = Date.now();
  const token = randomToken(32);
  const expiresAt = new Date(now + policy.idleMs);
  const absoluteExpiresAt = new Date(now + policy.absoluteMs);

  const idHash = sha256(token);
  // Rotate + insert in one round-trip to reduce DB connections during login bursts.
  await db.$executeRaw`
    WITH revoked AS (
      UPDATE sessions SET revoked_at = now()
      WHERE user_type = ${userType}::"UserType" AND user_id = ${userId} AND revoked_at IS NULL
    )
    INSERT INTO sessions (id_hash, user_type, user_id, expires_at, absolute_expires_at)
    VALUES (${idHash}, ${userType}::"UserType", ${userId}, ${expiresAt}, ${absoluteExpiresAt})`;
  if (userType === "STUDENT") {
    cacheSession(idHash, { userType, userId }, expiresAt.getTime(), absoluteExpiresAt.getTime());
  }
  (await cookies()).set(COOKIE_NAMES[userType], token, cookieOptions(absoluteExpiresAt));
}

export interface SessionInfo {
  userType: UserType;
  userId: string;
}

/**
 * Short in-memory cache of validated STUDENT sessions (per server instance). Every API call re-checks the
 * session, which would otherwise be one database read per request; with hundreds of students autosaving that
 * is the biggest avoidable load. Revocation (logout / new login elsewhere) can take up to the TTL to reach
 * other instances, which is acceptable for students. Admin sessions are never cached.
 */
const SESSION_CACHE_TTL_MS = envInt("SESSION_CACHE_TTL_MS", 120_000, 1000);
const SESSION_SLIDE_STEP_MS = envInt("SESSION_SLIDE_STEP_MS", 15 * MIN, MIN);
const SESSION_CACHE_MAX = envInt("SESSION_CACHE_MAX", 5_000, 100);
const sessionCache = new Map<string, { info: SessionInfo; cachedAt: number; expiresAt: number; absoluteExpiresAt: number }>();

function cacheSession(idHash: string, info: SessionInfo, expiresAt: number, absoluteExpiresAt: number) {
  if (sessionCache.size >= SESSION_CACHE_MAX) sessionCache.delete(sessionCache.keys().next().value as string);
  sessionCache.set(idHash, { info, cachedAt: Date.now(), expiresAt, absoluteExpiresAt });
}

/** Validates the cookie against the DB and slides the idle window. */
export async function getSession(userType: UserType): Promise<SessionInfo | null> {
  const token = (await cookies()).get(COOKIE_NAMES[userType])?.value;
  if (!token) return null;
  const idHash = sha256(token);
  if (userType === "STUDENT") {
    const c = sessionCache.get(idHash);
    const t = Date.now();
    if (c && t - c.cachedAt < SESSION_CACHE_TTL_MS && t < c.expiresAt && t < c.absoluteExpiresAt) return c.info;
  }
  const row = await db.session.findUnique({ where: { idHash } });
  const now = new Date();
  if (
    !row ||
    row.userType !== userType ||
    row.revokedAt ||
    row.expiresAt <= now ||
    row.absoluteExpiresAt <= now
  ) {
    sessionCache.delete(idHash);
    return null;
  }
  const idleMs = SESSION_POLICY[userType].idleMs;
  const next = new Date(Math.min(now.getTime() + idleMs, row.absoluteExpiresAt.getTime()));
  let expiresAtMs = row.expiresAt.getTime();
  if (next.getTime() - expiresAtMs > SESSION_SLIDE_STEP_MS) {
    await db.session.update({ where: { idHash: row.idHash }, data: { expiresAt: next } });
    expiresAtMs = next.getTime();
  }
  const info = { userType: row.userType, userId: row.userId };
  if (userType === "STUDENT") cacheSession(idHash, info, expiresAtMs, row.absoluteExpiresAt.getTime());
  return info;
}

export async function destroySession(userType: UserType) {
  const token = (await cookies()).get(COOKIE_NAMES[userType])?.value;
  if (token) {
    sessionCache.delete(sha256(token));
    await db.session.updateMany({
      where: { idHash: sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  (await cookies()).delete(COOKIE_NAMES[userType]);
}
