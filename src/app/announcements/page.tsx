import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/admin";
import { AnnouncementList } from "@/components/AnnouncementList";

export const dynamic = "force-dynamic";

export default async function AnnouncementsPage() {
  const student = await getViewerProfile("STUDENT");
  if (!student || student.role !== "STUDENT") redirect("/login");
  return (
    <AppShell name={student.name}>
      <PageHeader title="Announcements" subtitle="Notices and release notes from your institute." />
      <AnnouncementList />
    </AppShell>
  );
}
