import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/admin";
import { ResultsHistory } from "@/components/ResultsHistory";

export const dynamic = "force-dynamic";

export default async function ResultsPage() {
  const student = await getViewerProfile("STUDENT");
  if (!student || student.role !== "STUDENT") redirect("/login");
  return (
    <AppShell name={student.name}>
      <PageHeader title="My Results" subtitle="Every test you have completed, newest first." />
      <ResultsHistory />
    </AppShell>
  );
}
