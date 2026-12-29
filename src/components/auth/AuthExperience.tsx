"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { GraduationCap } from "lucide-react";
import { motion } from "motion/react";
import { SPRING_SOFT } from "@/components/motion";
import { StudentLoginForm } from "@/components/auth/StudentLoginForm";
import { AdminLoginForm } from "@/components/auth/AdminLoginForm";

/** Where the diagonal blade rests: opposite the form. */
const SWEEP = { student: 38.57, admin: -67.14 };

/** Portal sign-in card: student on /login, admin on /admin/login. */
export function AuthExperience({ initial }: { initial: "student" | "admin"; turnstileSiteKey?: string }) {
  if (initial === "admin") {
    return (
      <AuthCard mode="admin" who="Admin" copy={{ kicker: "Admin console", line: "Run the", accent: "exam.", text: "Upload questions, publish tests and review every result in one place." }}>
        <Heading title="Admin sign in" subtitle="Enter your email and phone number." />
        <AdminLoginForm active />
      </AuthCard>
    );
  }
  return (
    <AuthCard mode="student" who="Student" copy={{ kicker: "Student portal", line: "Welcome", accent: "back.", text: "Your tests and results are exactly where you left them." }}>
      <Heading title="Sign in" subtitle="Select your year and section, then enter your roll number." />
      <StudentLoginForm />
    </AuthCard>
  );
}

function AuthCard({
  mode,
  who,
  copy,
  children,
}: {
  mode: "student" | "admin";
  who: string;
  copy: { kicker: string; line: string; accent: string; text: string };
  children: ReactNode;
}) {
  const sweep = SWEEP[mode];
  return (
    <div className="auth-stage flex min-h-dvh flex-col items-center justify-center px-3 py-5 sm:px-4 sm:py-6">
      <div className="mb-4 text-center sm:mb-5">
        <div className="auth-brand">
          <Image src="/logo.png" alt="Infonis logo" width={48} height={48} unoptimized className="mx-auto mb-2.5 h-12 w-12 rounded-xl shadow-md" />
          <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-brand-300/80 sm:text-[11px] sm:tracking-[0.3em]">
            Infonis Test Platform
          </p>
        </div>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:mt-2 sm:text-4xl">
          {who} <span className="bg-gradient-to-r from-brand-300 to-amber-300 bg-clip-text text-transparent">sign in</span>
        </h1>
      </div>

      <div className="w-full max-w-4xl">
        <motion.div initial={{ opacity: 0, y: 20, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING_SOFT} className="auth" data-mode={mode}>
          <div className="auth__band pointer-events-none" style={{ transform: `skewX(12deg) translateX(${sweep}%)` }} aria-hidden>
            <span className="auth__edge auth__edge--lead" />
            <span className="auth__edge auth__edge--trail" />
            <div className="auth__inner" style={{ transform: `translateX(${-sweep}%) skewX(-12deg)` }}>
              <div className="auth__page">
                <div className={`auth__copy auth__copy--${mode}`} style={{ transform: "translateY(-50%)" }}>
                  <BladeCopy {...copy} />
                </div>
              </div>
            </div>
          </div>

          <section className={`auth__pane auth__pane--${mode} is-on`} aria-label={`${who} sign in`}>
            {children}
          </section>
        </motion.div>
      </div>
    </div>
  );
}

function BladeCopy({ kicker, line, accent, text }: { kicker: string; line: string; accent: string; text: string }) {
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.28em] text-orange-200">
        <GraduationCap className="h-4 w-4" /> {kicker}
      </div>
      <p className="text-3xl font-semibold leading-[1.06] tracking-tight lg:text-4xl">
        {line}
        <br />
        <em className="font-serif font-normal not-italic text-orange-200 [font-style:italic]">{accent}</em>
      </p>
      <p className="mt-4 text-sm leading-relaxed text-orange-100/85">{text}</p>
    </div>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h2>
      <div className="mt-1.5 h-0.5 w-10 rounded-full bg-gradient-to-r from-brand-600 to-amber-400" />
      <p className="mt-2 text-xs text-slate-500 sm:text-sm">{subtitle}</p>
    </div>
  );
}
