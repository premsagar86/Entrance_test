import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { TestRunner } from "@/components/TestRunner";

export const dynamic = "force-dynamic";

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession("STUDENT"))) redirect("/login");
  const { id } = await params;
  return <TestRunner testId={id} />;
}
