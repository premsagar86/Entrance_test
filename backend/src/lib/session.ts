import type { Request, Response } from "express";
import type { UserType } from "@prisma/client";
import { db } from "./db.js";
import { randomToken, sha256 } from "./crypto.js";
import { AUTH_COOKIE_NAMES, envInt } from "./env.js";

const MIN = 60_000;

export const SESSION_POLICY = {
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

function cookieOptions(expires?: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    ...(expires ? { expires } : {}),
  };
}

export function buildSessionTimes(userType: UserType) {
  const policy = SESSION_POLICY[userType];
  const now = Date.now();
  return {
    expiresAt: new Date(now + policy.idleMs),
    absoluteExpiresAt: new Date(now + policy.absoluteMs),
  };
}

export function attachSessionCookie(
  res: Response,
  userType: UserType,
  userId: string,
  idHash: string,
  token: string,
  times: { expiresAt: Date; absoluteExpiresAt: Date },
) {
  if (userType === "STUDENT") {
    cacheSession(idHash, { userType, userId }, times.expiresAt.getTime(), times.absoluteExpiresAt.getTime());
  }
  res.cookie(COOKIE_NAMES[userType], token, cookieOptions(times.absoluteExpiresAt));
}

export async function createSession(res: Response, userType: UserType, userId: string) {
  const times = buildSessionTimes(userType);
  const token = randomToken(32);
  const idHash = sha256(token);
  await db.$executeRaw`
    WITH revoked AS (
      UPDATE sessions SET revoked_at = now()
      WHERE user_type = ${userType}::"UserType" AND user_id = ${userId} AND revoked_at IS NULL
    )
    INSERT INTO sessions (id_hash, user_type, user_id, expires_at, absolute_expires_at)
    VALUES (${idHash}, ${userType}::"UserType", ${userId}, ${times.expiresAt}, ${times.absoluteExpiresAt})`;
  attachSessionCookie(res, userType, userId, idHash, token, times);
}

export interface SessionInfo {
  userType: UserType;
  userId: string;
}

const SESSION_CACHE_TTL_MS = envInt("SESSION_CACHE_TTL_MS", 120_000, 1000);
const SESSION_SLIDE_STEP_MS = envInt("SESSION_SLIDE_STEP_MS", 15 * MIN, MIN);
const SESSION_CACHE_MAX = envInt("SESSION_CACHE_MAX", 5_000, 100);
const sessionCache = new Map<string, { info: SessionInfo; cachedAt: number; expiresAt: number; absoluteExpiresAt: number }>();

function cacheSession(idHash: string, info: SessionInfo, expiresAt: number, absoluteExpiresAt: number) {
  if (sessionCache.size >= SESSION_CACHE_MAX) sessionCache.delete(sessionCache.keys().next().value as string);
  sessionCache.set(idHash, { info, cachedAt: Date.now(), expiresAt, absoluteExpiresAt });
}

/** Validates the cookie against the DB and slides the idle window. */
export async function getSession(req: Request, userType: UserType): Promise<SessionInfo | null> {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const token = cookies?.[COOKIE_NAMES[userType]];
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

export async function destroySession(req: Request, res: Response, userType: UserType) {
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const token = cookies?.[COOKIE_NAMES[userType]];
  if (token) {
    const idHash = sha256(token);
    sessionCache.delete(idHash);
    await db.session.updateMany({
      where: { idHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  res.clearCookie(COOKIE_NAMES[userType], cookieOptions());
}
