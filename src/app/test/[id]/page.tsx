import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { TestRunner } from "@/components/TestRunner";

export const dynamic = "force-dynamic";

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const student = await getViewerProfile("STUDENT");
  if (!student || student.role !== "STUDENT") redirect("/login");
  const { id } = await params;
  return <TestRunner testId={id} />;
}
