import { Router } from "express";
import type { Audience, Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "../lib/db.js";
import { HttpError, assertSameOrigin } from "../lib/auth.js";
import { parseParam, route } from "../lib/http.js";
import { getSession } from "../lib/session.js";
import { liveWhere } from "../lib/announcements.js";

export const announcementsRouter = Router();

announcementsRouter.get(
  "/",
  route(async (req, res) => {
    const admin = await getSession(req, "ADMIN");
    const student = admin ? null : await getSession(req, "STUDENT");
    const who = admin
      ? ({ userType: "ADMIN", userId: admin.userId } as const)
      : student
        ? ({ userType: "STUDENT", userId: student.userId } as const)
        : null;

    const includeDismissed = !!who && req.query.all === "1";
    const audiences: Audience[] = who ? [who.userType, "ALL"] : ["ALL"];
    const where: Prisma.AnnouncementWhereInput = {
      ...liveWhere(audiences),
      ...(who
        ? includeDismissed
          ? {}
          : { dismissals: { none: { userType: who.userType, userId: who.userId } } }
        : { type: { not: "RELEASE_NOTE" } }),
    };
    const items = await db.announcement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, body: true, type: true, createdAt: true },
    });
    res.setHeader("Cache-Control", "no-store");
    return res.json({ scope: who ? "user" : "public", items });
  }),
);

announcementsRouter.post(
  "/:id/dismiss",
  route(async (req, res) => {
    assertSameOrigin(req);
    const id = parseParam(z.string().min(1).max(40), req.params.id);
    const admin = await getSession(req, "ADMIN");
    const student = admin ? null : await getSession(req, "STUDENT");
    const who = admin
      ? ({ userType: "ADMIN", userId: admin.userId } as const)
      : student
        ? ({ userType: "STUDENT", userId: student.userId } as const)
        : null;
    if (!who) throw new HttpError(401, "Unauthorized");

    const audiences: Audience[] = [who.userType, "ALL"];
    const a = await db.announcement.findFirst({ where: { id, audience: { in: audiences } }, select: { id: true } });
    if (!a) throw new HttpError(404, "Not found");

    await db.announcementDismissal.upsert({
      where: { announcementId_userType_userId: { announcementId: id, userType: who.userType, userId: who.userId } },
      create: { announcementId: id, userType: who.userType, userId: who.userId },
      update: {},
    });
    return res.json({ ok: true });
  }),
);
