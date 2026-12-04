import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AppShell } from "@/components/AppShell";
import { StudentDashboard } from "@/components/StudentTests";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  // Validate the session with the backend API before rendering.
  const student = await getViewerProfile("STUDENT");
  if (!student || student.role !== "STUDENT") redirect("/login");
  const profile = { name: student.name, email: student.email, rollNo: student.rollNo ?? null, batch: student.batch ?? null };

  return (
    <AppShell name={profile.name}>
      <StudentDashboard profile={profile} />
    </AppShell>
  );
}
