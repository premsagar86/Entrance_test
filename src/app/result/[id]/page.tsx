import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AppShell } from "@/components/AppShell";
import { ResultView } from "@/components/ResultView";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const student = await getViewerProfile("STUDENT");
  if (!student || student.role !== "STUDENT") redirect("/login");
  return (
    <AppShell name={student.name}>
      <ResultView attemptId={id} />
    </AppShell>
  );
}
