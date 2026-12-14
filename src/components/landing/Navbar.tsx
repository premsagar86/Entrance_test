"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, GraduationCap, HelpCircle, LayoutDashboard, Menu, ShieldCheck, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { HoverMenu, HoverMenuItem } from "@/components/HoverMenu";
import { SPRING_UI } from "@/components/motion";
import { Logo } from "@/components/ui";
export type Viewer = "STUDENT" | "ADMIN" | "SUPER_ADMIN" | null;

const LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how", label: "How it works" },
  { href: "#audience", label: "Students & admins" },
  { href: "#faq", label: "FAQ" },
];

export function Navbar({ viewer }: { viewer: Viewer }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const buttons =
    viewer === null ? (
      <>
        <Link href="/admin/login" className="hidden h-10 items-center rounded-lg border border-orange-200/90 bg-surface px-4 text-sm font-semibold text-slate-700 transition hover:bg-orange-50/70 md:inline-flex">
          Admin sign in
        </Link>
        <Link href="/login" className="hidden h-10 items-center rounded-lg border border-orange-200/90 bg-surface px-4 text-sm font-semibold text-slate-700 transition hover:bg-orange-50/70 sm:inline-flex">
          Sign in
        </Link>
        <Link href="/signup" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-amber-500 px-3 text-xs font-semibold text-white shadow-sm transition hover:from-brand-700 hover:to-amber-600 sm:h-10 sm:px-4 sm:text-sm">
          Student sign up
        </Link>
      </>
    ) : (
      <Link
        href={viewer === "SUPER_ADMIN" ? "/super-admin" : viewer === "ADMIN" ? "/admin" : "/dashboard"}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-amber-500 px-3 text-xs font-semibold text-white shadow-sm transition hover:from-brand-700 hover:to-amber-600 sm:h-10 sm:px-4 sm:text-sm"
      >
        {viewer === "SUPER_ADMIN" ? "Super admin dashboard" : viewer === "ADMIN" ? "Go to admin panel" : "Go to dashboard"} <ArrowRight className="h-4 w-4" />
      </Link>
    );

  return (
    <header className={`sticky top-0 z-40 transition-all ${scrolled ? "border-b border-orange-200/70 bg-[#fffaf2]/85 shadow-sm backdrop-blur-lg" : "bg-transparent"}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" aria-label="Infonis home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 md:flex" aria-label="Sections">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-sm font-medium text-slate-600 transition hover:text-brand-600">
              {l.label}
            </a>
          ))}
          <HoverMenu label="Explore" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-slate-600 transition hover:bg-orange-50/80 hover:text-brand-600">
            <HoverMenu label="For Students" icon={GraduationCap}>
              <HoverMenuItem label="Student sign up" href="/signup" icon={GraduationCap} />
              <HoverMenuItem label="Student sign in" href="/login" icon={GraduationCap} />
              <HoverMenuItem label="How it works" href="#how" icon={BookOpen} />
              <HoverMenuItem label="Student FAQ" href="#faq" icon={HelpCircle} />
            </HoverMenu>
            <HoverMenu label="For Admins" icon={ShieldCheck}>
              <HoverMenuItem label="Admin sign in" href="/admin/login" icon={ShieldCheck} />
              <HoverMenuItem label="Features" href="#features" icon={LayoutDashboard} />
              <HoverMenuItem label="Admin console" href="/admin" icon={LayoutDashboard} />
            </HoverMenu>
            <HoverMenuItem label="Help & guides" href="/help" icon={HelpCircle} />
          </HoverMenu>
        </nav>
        <div className="flex items-center gap-2">
          {buttons}
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0, pointerEvents: "none" }}
            transition={SPRING_UI}
            className="overflow-hidden border-t border-slate-200 bg-white px-4 md:hidden"
            aria-label="Sections"
          >
            <div className="py-3">
              {LINKS.map((l) => (
                <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  {l.label}
                </a>
              ))}
              {viewer === null && (
                <>
                  <Link href="/login" onClick={() => setOpen(false)} className="mt-1 block rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                    Student sign in
                  </Link>
                  <Link href="/admin/login" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-brand-600 hover:bg-brand-50">
                    Admin sign in
                  </Link>
                </>
              )}
              <Link href="/help" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Help &amp; guides
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
