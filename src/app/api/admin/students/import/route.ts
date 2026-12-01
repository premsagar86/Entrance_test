import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, assertSameOrigin, handleError, requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { MAX_IMPORT_BYTES, parseStudentImportCsv } from "@/lib/student-import";

export const dynamic = "force-dynamic";

/** Body: raw CSV text with header: email,name,dob,rollNo/roll_number,batch */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const admin = await requireAdmin();
    const text = await req.text();
    if (text.length > MAX_IMPORT_BYTES) throw new HttpError(413, "File too large");

    let parsed;
    try {
      parsed = parseStudentImportCsv(text, env().DOB_PEPPER);
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "Invalid CSV");
    }

    const { valid, errors } = parsed;
    const result = valid.length > 0 ? await db.student.createMany({ data: valid, skipDuplicates: true }) : { count: 0 };
    await audit(`admin:${admin.userId}`, "student.import", { created: result.count, rejected: errors.length });
    return NextResponse.json({
      created: result.count,
      skippedExisting: valid.length - result.count,
      rejected: errors.length,
      errors: errors.slice(0, 100),
    });
  } catch (e) {
    return handleError(e);
  }
}
