import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/crypto.js";

const db = new PrismaClient();

/** Digits only (an optional leading + is dropped); must match src/lib/phone.ts. */
function normalizePhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-().]/g, "");
  return /^\+?\d{8,15}$/.test(cleaned) ? cleaned.replace(/^\+/, "") : null;
}

function defaultInviteCode(seed: string): string {
  return createHash("sha256").update(seed).digest("hex").slice(0, 8).toUpperCase();
}

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const phone = normalizePhone(process.env.SEED_ADMIN_PHONE?.trim() ?? "");
  const name = process.env.SEED_ADMIN_NAME?.trim() || "Admin";
  const college = process.env.SEED_ADMIN_COLLEGE?.trim() || "Default College";
  const inviteCode = process.env.SEED_ADMIN_CODE?.trim().toUpperCase() || (email ? defaultInviteCode(email) : "");

  const superEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const superPhone = normalizePhone(
    (process.env.SEED_SUPER_ADMIN_PHONE ?? process.env.SEED_SUPER_ADMIN_PASSWORD ?? "").trim(),
  );
  const superName = process.env.SEED_SUPER_ADMIN_NAME?.trim() || "Super Admin";

  if (!email && !superEmail) {
    throw new Error(
      "Set SEED_ADMIN_EMAIL + SEED_ADMIN_PHONE and/or SEED_SUPER_ADMIN_EMAIL + SEED_SUPER_ADMIN_PHONE",
    );
  }

  if (email) {
    if (!phone) throw new Error("Invalid SEED_ADMIN_PHONE (8-15 digits required)");
    const passwordHash = await hashPassword(phone);
    await db.admin.upsert({
      where: { email },
      update: { phone, passwordHash, name, college },
      create: { email, phone, passwordHash, name, college, inviteCode, role: "ADMIN", isActive: true },
    });
    console.log("Seeded admin", email, `(${college}, code: ${inviteCode})`);
  }

  if (superEmail) {
    if (!superPhone) throw new Error("Invalid SEED_SUPER_ADMIN_PHONE (8-15 digits required)");
    const passwordHash = await hashPassword(superPhone);
    await db.admin.upsert({
      where: { email: superEmail },
      update: {
        phone: superPhone,
        passwordHash,
        name: superName,
        role: "SUPER_ADMIN",
        isActive: true,
      },
      create: {
        email: superEmail,
        phone: superPhone,
        passwordHash,
        name: superName,
        college: "Platform Administration",
        inviteCode: `SUP-${defaultInviteCode(superEmail)}`,
        role: "SUPER_ADMIN",
        isActive: true,
      },
    });
    console.log("Seeded super admin", superEmail);
  }

  // Ensure every existing admin with a phone and every student with a roll number has a hashed password stored.
  const adminsToHash = await db.admin.findMany({
    where: { passwordHash: null, phone: { not: null } },
    select: { id: true, phone: true },
  });
  for (const a of adminsToHash) {
    const p = normalizePhone(a.phone ?? "");
    if (!p) continue;
    const passwordHash = await hashPassword(p);
    await db.admin.update({ where: { id: a.id }, data: { passwordHash } });
  }

  const studentsToHash = await db.student.findMany({
    where: { passwordHash: null, rollNo: { not: null } },
    select: { id: true, rollNo: true },
  });
  await Promise.all(
    studentsToHash.map(async (s) => {
      const r = s.rollNo?.trim().toLowerCase();
      if (!r) return;
      const passwordHash = await hashPassword(r);
      await db.student.update({ where: { id: s.id }, data: { passwordHash } });
    }),
  );
  if (adminsToHash.length > 0 || studentsToHash.length > 0) {
    console.log(`Backfilled password hashes: ${adminsToHash.length} admins, ${studentsToHash.length} students`);
  }
}

main().finally(() => db.$disconnect());
