"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, GraduationCap } from "lucide-react";
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from "motion/react";
import { api } from "@/lib/client-api";
import { SPRING_BLADE, SPRING_SOFT, SPRING_UI } from "@/components/motion";
import { resolveTurnstileSiteKey } from "@/components/Turnstile";
import { StudentLoginForm } from "@/components/auth/StudentLoginForm";
import { AdminLoginForm } from "@/components/auth/AdminLoginForm";

type Mode = "student" | "admin";
const SWEEP_STUDENT = 38.57;
const SWEEP_ADMIN = -67.14;
const SWEEP_MID = (SWEEP_STUDENT + SWEEP_ADMIN) / 2;
const PATH: Record<Mode, string> = { student: "/login", admin: "/admin/login" };

/**
 * One card, two sign-in flows. A spring-driven skewed blade sweeps across the card
 * and turns around smoothly from its current position and velocity if interrupted mid-flight.
 */
export function AuthExperience({ initial, turnstileSiteKey = "" }: { initial: Mode; turnstileSiteKey?: string }) {
  const [mode, setMode] = useState<Mode>(initial);
  const [paneMode, setPaneMode] = useState<Mode>(initial);
  const [resolvedSiteKey, setResolvedSiteKey] = useState(() => resolveTurnstileSiteKey(turnstileSiteKey));
  const studentPane = useRef<HTMLElement>(null);
  const adminPane = useRef<HTMLElement>(null);
  const targetModeRef = useRef<Mode>(initial);
  const animRef = useRef<ReturnType<typeof animate> | null>(null);

  const sweep = useMotionValue(initial === "admin" ? SWEEP_ADMIN : SWEEP_STUDENT);
  const bandTransform = useTransform(sweep, (v) => `skewX(12deg) translateX(${v}%)`);
  const innerTransform = useTransform(sweep, (v) => `translateX(${-v}%) skewX(-12deg)`);

  useMotionValueEvent(sweep, "change", (v) => {
    const crossed: Mode = v < SWEEP_MID ? "admin" : "student";
    setPaneMode((prev) => (prev === crossed ? prev : crossed));
  });

  // The hidden form must not be reachable by keyboard or screen reader.
  useEffect(() => {
    const set = (el: HTMLElement | null, off: boolean) => {
      if (el) (el as HTMLElement & { inert: boolean }).inert = off;
    };
    set(studentPane.current, paneMode !== "student");
    set(adminPane.current, paneMode !== "admin");
  }, [paneMode]);

  useEffect(() => () => animRef.current?.stop(), []);

  // Fallback for dev/split deployments where frontend env did not inline the public Turnstile key.
  useEffect(() => {
    if (resolvedSiteKey) return;
    let cancelled = false;
    api<{ turnstileSiteKey?: string }>("GET", "/api/auth/config").then((res) => {
      const k = res.ok ? res.data.turnstileSiteKey?.trim() : "";
      if (!cancelled && k) setResolvedSiteKey(k);
    });
    return () => {
      cancelled = true;
    };
  }, [resolvedSiteKey]);

  const go = useCallback(
    (next: Mode) => {
      if (next === mode) return;
      targetModeRef.current = next;
      const instant =
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        window.matchMedia("(max-width: 767px)").matches;
      window.history.replaceState(null, "", PATH[next]);
      setMode(next);

      const focusTarget = () => {
        const pane = next === "student" ? studentPane.current : adminPane.current;
        pane?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true });
      };

      if (instant) {
        animRef.current?.stop();
        sweep.set(next === "admin" ? SWEEP_ADMIN : SWEEP_STUDENT);
        setPaneMode(next);
        focusTarget();
        return;
      }

      // Calling animate on an active MotionValue preserves current position and velocity automatically.
      animRef.current = animate(sweep, next === "admin" ? SWEEP_ADMIN : SWEEP_STUDENT, {
        ...SPRING_BLADE,
        onComplete: () => {
          if (targetModeRef.current === next) {
            setPaneMode(next);
            focusTarget();
          }
        },
      });
    },
    [mode, sweep],
  );

  return (
    <div className="auth-stage flex min-h-screen flex-col items-center justify-center px-4 py-6">
      <div className="mb-5 text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-brand-300/70">Aptitude Test Platform</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          {mode === "student" ? "Student" : "Admin"} <span className="bg-gradient-to-r from-brand-400 to-cyan-300 bg-clip-text text-transparent">sign in</span>
        </h1>
      </div>

      <div className="w-full max-w-4xl">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_SOFT}
          className="auth"
          data-mode={mode}
        >
          {/* The blade (desktop only, non-blocking pointer-events-none) */}
          <motion.div
            className="auth__band pointer-events-none"
            style={{ transform: bandTransform }}
            aria-hidden={paneMode === mode ? undefined : true}
          >
            <span className="auth__edge auth__edge--lead" />
            <span className="auth__edge auth__edge--trail" />
            <motion.div className="auth__inner" style={{ transform: innerTransform }}>
              <div className="auth__page">
                <motion.div
                  initial={false}
                  animate={{ opacity: mode === "student" ? 1 : 0, y: mode === "student" ? "-50%" : "-46%" }}
                  transition={SPRING_UI}
                  className="auth__copy auth__copy--student"
                >
                  <BladeCopy
                    kicker="Student portal"
                    line="Welcome"
                    accent="back."
                    text="Your tests and results are exactly where you left them."
                  />
                </motion.div>
                <motion.div
                  initial={false}
                  animate={{ opacity: mode === "admin" ? 1 : 0, y: mode === "admin" ? "-50%" : "-46%" }}
                  transition={SPRING_UI}
                  className="auth__copy auth__copy--admin"
                >
                  <BladeCopy kicker="Admin console" line="Run the" accent="exam." text="Upload questions, publish tests and review every result in one place." />
                </motion.div>
              </div>
            </motion.div>
          </motion.div>

          {/* Mobile: tabs replace the blade */}
          <div className="auth__tabs relative grid-cols-2 gap-1 border-b border-slate-200 bg-white/70 p-1.5" role="tablist">
            {(["student", "admin"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => go(m)}
                className={`relative rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${mode === m ? "text-white" : "text-slate-600"}`}
              >
                {mode === m && (
                  <motion.span
                    layoutId="auth-mobile-tab"
                    transition={SPRING_UI}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-brand-600 to-cyan-500 shadow-sm"
                  />
                )}
                <span className="relative z-10">{m === "student" ? "Student" : "Admin"}</span>
              </button>
            ))}
          </div>

          {/* Student pane */}
          <motion.section
            ref={studentPane}
            initial={false}
            animate={{ opacity: paneMode === "student" ? 1 : 0, y: paneMode === "student" ? 0 : 8 }}
            transition={SPRING_UI}
            className={`auth__pane auth__pane--student ${paneMode === "student" ? "is-on" : "pointer-events-none"}`}
            aria-label="Student sign in"
          >
            <Heading title="Sign in" subtitle="Use your registered email to start your test." />
            <StudentLoginForm active={paneMode === "student"} turnstileSiteKey={resolvedSiteKey} />
            <SwitchLink onClick={() => go("admin")} lead="Are you an administrator?" action="Admin sign in" />
          </motion.section>

          {/* Admin pane */}
          <motion.section
            ref={adminPane}
            initial={false}
            animate={{ opacity: paneMode === "admin" ? 1 : 0, y: paneMode === "admin" ? 0 : 8 }}
            transition={SPRING_UI}
            className={`auth__pane auth__pane--admin ${paneMode === "admin" ? "is-on" : "pointer-events-none"}`}
            aria-label="Admin sign in"
          >
            <Heading title="Admin sign in" subtitle="Enter your email and phone number." />
            <AdminLoginForm active={paneMode === "admin"} turnstileSiteKey={resolvedSiteKey} />
            <SwitchLink onClick={() => go("student")} lead="Are you a student?" action="Student sign in" />
          </motion.section>
        </motion.div>
      </div>
    </div>
  );
}

function BladeCopy({ kicker, line, accent, text }: { kicker: string; line: string; accent: string; text: string }) {
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.28em] text-cyan-300">
        <GraduationCap className="h-4 w-4" /> {kicker}
      </div>
      <p className="text-4xl font-semibold leading-[1.05] tracking-tight">
        {line}
        <br />
        <em className="font-serif font-normal not-italic text-cyan-300 [font-style:italic]">{accent}</em>
      </p>
      <p className="mt-4 text-sm leading-relaxed text-blue-100/80">{text}</p>
    </div>
  );
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
      <div className="mt-2 h-0.5 w-10 rounded-full bg-gradient-to-r from-brand-600 to-cyan-400" />
      <p className="mt-3 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}

function SwitchLink({ onClick, lead, action }: { onClick: () => void; lead: string; action: string }) {
  return (
    <p className="mt-6 text-center text-sm text-slate-500">
      {lead}{" "}
      <button type="button" onClick={onClick} className="group inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700">
        {action}
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </button>
    </p>
  );
}
