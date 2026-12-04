import { redirect } from "next/navigation";
import { getViewerProfile } from "@/lib/backend";
import { AdminSidebar } from "@/components/AdminNav";
import { Announcements } from "@/components/Announcements";
import { ToastProvider } from "@/components/Toast";

export const dynamic = "force-dynamic";

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  // Real session check via backend API (middleware only checks the cookie exists).
  const admin = await getViewerProfile("ADMIN");
  if (!admin || admin.role !== "ADMIN") redirect("/admin/login");

  return (
    <ToastProvider>
    <AdminSidebar adminName={admin.name}>
      <main className="mx-auto min-w-0 max-w-7xl px-4 py-6 sm:px-8 lg:py-8">
        <Announcements />
        {children}
      </main>
    </AdminSidebar>
    </ToastProvider>
  );
}
