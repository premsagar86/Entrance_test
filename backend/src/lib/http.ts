import type { NextFunction, Request, Response } from "express";
import type { z } from "zod";
import { HttpError, assertSameOrigin, handleError } from "./auth.js";

/** Extracts client IP from trusted proxy headers without trusting spoofable early XFF hops. */
export function clientIp(req: Request): string {
  const header = process.env.CLIENT_IP_HEADER?.trim() || "x-real-ip";
  const trusted = req.get(header)?.trim();
  if (trusted) return trusted;
  const xff = req.get("x-forwarded-for");
  return xff?.split(",").pop()?.trim() || req.ip || "unknown";
}

/** Reads raw request body text safely capped at `maxBytes`. */
export function readBodyText(req: Request, maxBytes: number): string {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) throw new HttpError(413, "Payload too large");
    return req.body.toString("utf8");
  }
  if (typeof req.body === "string") {
    if (Buffer.byteLength(req.body, "utf8") > maxBytes) throw new HttpError(413, "Payload too large");
    return req.body;
  }
  if (req.body && typeof req.body === "object") {
    const text = JSON.stringify(req.body);
    if (Buffer.byteLength(text, "utf8") > maxBytes) throw new HttpError(413, "Payload too large");
    return text;
  }
  return "";
}

/** Same-origin check + size-capped, strictly validated JSON body. */
export function parseJson<T extends z.ZodType>(
  req: Request,
  schema: T,
  maxBytes = 64 * 1024,
): z.infer<T> {
  assertSameOrigin(req);
  const text = readBodyText(req, maxBytes);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, "Invalid input");
  return r.data;
}

export function parseParam<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new HttpError(400, "Invalid input");
  return r.data;
}

/** Wraps async Express handlers so any thrown error flows cleanly through handleError. */
export function route(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch((e) => handleError(res, e));
  };
}
