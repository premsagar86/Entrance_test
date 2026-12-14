import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { SuperAdminShell } from "@/components/AdminNav";
import { ToastProvider } from "@/components/Toast";

export const dynamic = "force-dynamic";

export default async function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewerProfile("ADMIN");
  if (!viewer) redirect("/admin/login");
  if (viewer.role !== "SUPER_ADMIN") redirect("/admin");

  return (
    <ToastProvider>
      <SuperAdminShell name={viewer.name}>{children}</SuperAdminShell>
    </ToastProvider>
  );
}
