import type { Request, Response } from "express";
import type { UserType } from "@prisma/client";
import { allowedOrigins } from "./env.js";
import { PasswordQueueOverloadError } from "./crypto.js";
import { getSession, type SessionInfo } from "./session.js";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(req: Request, userType: UserType): Promise<SessionInfo> {
  const s = await getSession(req, userType);
  if (!s) throw new HttpError(401, "Unauthorized");
  return s;
}

export const requireAdmin = (req: Request) => requireUser(req, "ADMIN");
export const requireStudent = (req: Request) => requireUser(req, "STUDENT");

/**
 * CSRF defence in depth: verifies Origin matches either the current Host or an explicitly configured
 * frontend origin (when Next.js rewrites proxy /api/*), plus the custom X-Requested-With header.
 */
export function assertSameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const originHeader = req.get("origin");
  const host = req.get("x-forwarded-host") || req.get("host");
  if (!originHeader || !host) throw new HttpError(403, "Forbidden");
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    throw new HttpError(403, "Forbidden");
  }
  const sameHost = parsed.host === host;
  const trustedProxyOrigin = allowedOrigins().has(parsed.origin);
  if (!sameHost && !trustedProxyOrigin) throw new HttpError(403, "Forbidden");
  if (req.get("x-requested-with") !== "fetch") throw new HttpError(403, "Forbidden");
}

export function handleError(res: Response, e: unknown) {
  if (e instanceof HttpError) {
    return res.status(e.status).json({ error: e.message });
  }
  if (e instanceof PasswordQueueOverloadError) {
    return res.status(503).setHeader("Retry-After", "5").json({ error: e.message });
  }
  const typed = e as { type?: string; status?: number; code?: string };
  if (typed?.type === "entity.too.large" || typed?.status === 413 || typed?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "Payload too large" });
  }
  console.error(e);
  return res.status(500).json({ error: "Internal error" });
}
