import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AdminSidebar } from "@/components/AdminNav";
import { ToastProvider } from "@/components/Toast";

export const dynamic = "force-dynamic";

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  // Real session check via backend API (middleware only checks the cookie exists).
  const admin = await getViewerProfile("ADMIN");
  if (!admin) redirect("/admin/login");
  if (admin.role === "SUPER_ADMIN") redirect("/super-admin");
  if (admin.role !== "ADMIN") redirect("/admin/login");

  return (
    <ToastProvider>
      <AdminSidebar adminName={admin.name} college={admin.college} inviteCode={admin.inviteCode}>
        <main className="mx-auto min-w-0 max-w-7xl px-4 py-6 sm:px-8 lg:py-8">{children}</main>
      </AdminSidebar>
    </ToastProvider>
  );
}
