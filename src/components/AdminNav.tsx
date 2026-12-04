"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, Compass, FileUp, GraduationCap, HelpCircle, Home, LayoutDashboard, Megaphone, Menu, Trophy, User, Users, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { prefetchApi } from "@/lib/client-api";
import { HoverMenu, HoverMenuItem } from "@/components/HoverMenu";
import { LogoutButton } from "@/components/LogoutButton";
import { SPRING_SOFT, SPRING_UI } from "@/components/motion";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  /** Extra path prefixes that should also highlight this item. */
  also?: string[];
}

const ADMIN_ITEMS: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/students", label: "Students", icon: Users },
  { href: "/admin/documents", label: "Documents", icon: FileUp },
  { href: "/admin/tests", label: "Tests", icon: BookOpen },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
];

const STUDENT_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/results", label: "My Results", icon: Trophy, also: ["/result"] },
  { href: "/announcements", label: "Announcements", icon: Megaphone },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/help", label: "Help", icon: HelpCircle },
];

export function AdminSidebar({ adminName, children }: { adminName: string; children: ReactNode }) {
  return (
    <PortalSidebar name={adminName} role="Administrator" panelLabel="Admin Panel" logoutTo="/admin/login" items={ADMIN_ITEMS}>
      {children}
    </PortalSidebar>
  );
}

export function StudentSidebar({ name, children }: { name: string; children: ReactNode }) {
  return (
    <PortalSidebar name={name} role="Student" panelLabel="Student Portal" logoutTo="/login" items={STUDENT_ITEMS}>
      {children}
    </PortalSidebar>
  );
}

const ROUTE_API_PREFETCH: Record<string, string[]> = {
  "/admin/students": ["/api/admin/students?page=1&q="],
  "/admin/documents": ["/api/admin/documents"],
  "/admin/tests": ["/api/admin/tests"],
  "/admin/announcements": ["/api/admin/announcements"],
  "/dashboard": ["/api/student/tests", "/api/announcements"],
  "/results": ["/api/student/results", "/api/announcements"],
  "/announcements": ["/api/announcements?all=1"],
};

/** Full-height sidebar (collapsible on desktop, drawer on mobile) wrapping the page content. */
function PortalSidebar({ name: adminName, role, panelLabel, logoutTo, items, children }: { name: string; role: string; panelLabel: string; logoutTo: string; items: NavItem[]; children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);

  const warmRoute = (href: string) => {
    router.prefetch(href);
    for (const url of ROUTE_API_PREFETCH[href] ?? []) prefetchApi(url);
  };

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("admin-sidebar") === "collapsed");
    } catch {}
  }, []);
  useEffect(() => setOpen(false), [path]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("admin-sidebar", next ? "collapsed" : "expanded");
    } catch {}
  };

  const nav = (compact: boolean) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main">
      {items.map(({ href, label, icon: Icon, exact, also }) => {
        const active = exact ? path === href : [href, ...(also ?? [])].some((p) => path === p || path.startsWith(p + "/"));
        return (
          <Link
            key={href}
            href={href}
            title={label}
            aria-current={active ? "page" : undefined}
            onMouseEnter={() => warmRoute(href)}
            onFocus={() => warmRoute(href)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${compact ? "justify-center" : ""} ${
              active ? "bg-brand-50 text-brand-600" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            {!compact && label}
          </Link>
        );
      })}
    </nav>
  );

  const brand = (compact: boolean) => (
    <div className={`border-b border-slate-100 ${compact ? "px-3 py-5" : "px-6 py-6"}`}>
      <div className={`flex items-center gap-2.5 ${compact ? "justify-center" : ""}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-cyan-500 text-white shadow-sm">
          <GraduationCap className="h-5 w-5" />
        </span>
        {!compact && (
          <div>
            <p className="text-xl font-extrabold leading-none tracking-tight text-slate-900">
              APTITUDE<span className="text-brand-600">/</span>
            </p>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-slate-400">{panelLabel}</p>
          </div>
        )}
      </div>
    </div>
  );

  const isAdmin = role === "Administrator";
  const quickMenu = (compact: boolean, placement: "right-end" | "top-start" = "right-end") => (
    <div className="border-t border-slate-100 px-3 py-2">
      <HoverMenu
        label="Quick menu"
        icon={Compass}
        compact={compact}
        placement={placement}
        title="Quick menu"
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 ${
          compact ? "justify-center" : "justify-between"
        }`}
      >
        {isAdmin ? (
          <>
            <HoverMenu label="Manage" icon={LayoutDashboard}>
              <HoverMenuItem label="Dashboard" href="/admin" icon={LayoutDashboard} />
              <HoverMenuItem label="Students" href="/admin/students" icon={Users} />
              <HoverMenuItem label="Documents" href="/admin/documents" icon={FileUp} />
              <HoverMenuItem label="Tests" href="/admin/tests" icon={BookOpen} />
              <HoverMenuItem label="Announcements" href="/admin/announcements" icon={Megaphone} />
            </HoverMenu>
            <HoverMenu label="Shortcuts" icon={BookOpen}>
              <HoverMenuItem label="Upload question paper" href="/admin/documents" icon={FileUp} />
              <HoverMenuItem label="Create or edit tests" href="/admin/tests" icon={BookOpen} />
              <HoverMenuItem label="Manage student roster" href="/admin/students" icon={Users} />
              <HoverMenuItem label="Publish announcement" href="/admin/announcements" icon={Megaphone} />
            </HoverMenu>
          </>
        ) : (
          <HoverMenu label="Portal" icon={LayoutDashboard}>
            <HoverMenuItem label="Dashboard" href="/dashboard" icon={LayoutDashboard} />
            <HoverMenuItem label="My Results" href="/results" icon={Trophy} />
            <HoverMenuItem label="Announcements" href="/announcements" icon={Megaphone} />
            <HoverMenuItem label="Profile" href="/profile" icon={User} />
          </HoverMenu>
        )}
        <HoverMenu label="Resources" icon={HelpCircle}>
          <HoverMenuItem label="Help & guides" href="/help" icon={HelpCircle} />
          <HoverMenuItem label="Landing page" href="/" icon={Home} />
        </HoverMenu>
      </HoverMenu>
    </div>
  );

  const footer = (compact: boolean) => (
    <div className="border-t border-slate-100 p-3">
      {!compact && (
        <div className="mb-2 flex items-center gap-2.5 px-3 py-1.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
            {adminName.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium leading-tight text-slate-900">{adminName}</p>
            <p className="text-xs text-slate-500">{role}</p>
          </div>
        </div>
      )}
      <LogoutButton to={logoutTo} variant="sidebar" collapsed={compact} />
    </div>
  );

  return (
    <div className="min-h-dvh overflow-x-hidden bg-app">
      {/* Desktop sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 76 : 260 }}
        transition={SPRING_SOFT}
        className="fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-200 bg-white lg:flex"
      >
        {brand(collapsed)}
        {nav(collapsed)}
        {quickMenu(collapsed)}
        {footer(collapsed)}
        <button
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3.5 top-8 flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-brand-600 shadow-sm transition hover:bg-brand-50"
        >
          <motion.span animate={{ rotate: collapsed ? 180 : 0 }} transition={SPRING_UI} className="inline-flex">
            <ChevronLeft className="h-4 w-4" />
          </motion.span>
        </button>
      </motion.aside>

      {/* Mobile top bar + drawer */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
        <p className="text-lg font-extrabold tracking-tight text-slate-900">
          APTITUDE<span className="text-brand-600">/</span>
        </p>
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
          <Menu className="h-5 w-5" />
        </button>
      </header>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, pointerEvents: "none" }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="absolute inset-0 bg-slate-900/40"
              onClick={() => setOpen(false)}
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%", pointerEvents: "none" }}
              transition={SPRING_SOFT}
              className="absolute inset-y-0 left-0 flex w-[min(84vw,280px)] flex-col bg-white shadow-xl"
            >
              <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
              {brand(false)}
              {nav(false)}
              {quickMenu(false, "top-start")}
              {footer(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className={`transition-[padding] duration-200 ${collapsed ? "lg:pl-[76px]" : "lg:pl-[260px]"}`}>{children}</div>
    </div>
  );
}
