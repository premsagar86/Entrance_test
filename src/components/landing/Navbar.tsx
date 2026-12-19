"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SPRING_UI } from "@/components/motion";
import { Logo } from "@/components/ui";
import { portalHref, portalLabel, type Viewer } from "@/components/landing/viewer";

export type { Viewer };

const LINKS = [
  { href: "/about", label: "About" },
  { href: "/#how", label: "How it works" },
  { href: "/#features", label: "Features" },
  { href: "/#faq", label: "FAQ" },
];

const PRIMARY = "inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white transition hover:bg-brand-700";

export function Navbar({ viewer }: { viewer: Viewer }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className={`sticky top-0 z-40 transition-all ${scrolled ? "border-b border-orange-200/70 bg-cream-50/90 backdrop-blur-lg" : "bg-transparent"}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" aria-label="Infonis home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-5 md:flex lg:gap-8" aria-label="Sections">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm font-medium text-slate-600 transition hover:text-brand-600">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          {viewer === null ? (
            <>
              <Link href="/admin/login" className="hidden text-sm font-medium text-slate-600 transition hover:text-brand-600 sm:inline">
                Admin
              </Link>
              <Link href="/login" className={PRIMARY}>
                Student sign in
              </Link>
            </>
          ) : (
            <Link href={portalHref(viewer)} className={PRIMARY}>
              {portalLabel(viewer)} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <button onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} className="rounded-lg p-2 text-slate-600 hover:bg-orange-50 md:hidden">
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
            className="overflow-hidden border-t border-orange-100 bg-cream-50 px-4 md:hidden"
            aria-label="Sections"
          >
            <div className="py-3">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-orange-50">
                  {l.label}
                </Link>
              ))}
              {viewer === null && (
                <>
                  <Link href="/signup" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-brand-700 hover:bg-orange-50">
                    Student sign up
                  </Link>
                  <Link href="/admin/login" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-orange-50">
                    Admin sign in
                  </Link>
                </>
              )}
              <Link href="/help" onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-orange-50">
                Help &amp; guides
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
