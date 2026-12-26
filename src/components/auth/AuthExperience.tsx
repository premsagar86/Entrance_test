"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { GraduationCap } from "lucide-react";
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from "motion/react";
import { SPRING_BLADE, SPRING_SOFT, SPRING_UI } from "@/components/motion";
import { StudentLoginForm } from "@/components/auth/StudentLoginForm";
import { StudentSignupForm } from "@/components/auth/StudentSignupForm";
import { AdminLoginForm } from "@/components/auth/AdminLoginForm";

type InitialMode = "student" | "admin" | "signin" | "signup";
type StudentView = "signin" | "signup";
type Side = "left" | "right";

const SWEEP_LEFT_PANE = 38.57; // Blade rests on the right while Student Sign in is on the left.
const SWEEP_RIGHT_PANE = -67.14; // Blade rests on the left while Student Sign up / Admin Sign in is on the right.
const SWEEP_MID = (SWEEP_LEFT_PANE + SWEEP_RIGHT_PANE) / 2;

const STUDENT_PATH: Record<StudentView, string> = {
  signin: "/login",
  signup: "/signup",
};

function resolveStudentView(initial: InitialMode, initialStudentTab?: "signin" | "signup"): StudentView {
  return initial === "signup" || initialStudentTab === "signup" ? "signup" : "signin";
}

function sideOf(view: StudentView): Side {
  return view === "signin" ? "left" : "right";
}

/**
 * Portal authentication card:
 * - Student routes (/login, /signup): strictly Student Sign in (left) <-> Student Sign up (right)
 *   with a sweeping diagonal blade and zero Admin sign-in visibility.
 * - Admin route (/admin/login): dedicated Admin Sign in view.
 */
export function AuthExperience({
  initial,
  initialStudentTab,
}: {
  initial: InitialMode;
  initialStudentTab?: "signin" | "signup";
  turnstileSiteKey?: string;
}) {
  if (initial === "admin") {
    return <AdminAuthCard />;
  }
  return <StudentAuthCard initialView={resolveStudentView(initial, initialStudentTab)} />;
}

function StudentAuthCard({ initialView }: { initialView: StudentView }) {
  const [view, setView] = useState<StudentView>(initialView);
  const [paneSide, setPaneSide] = useState<Side>(sideOf(initialView));

  const leftPane = useRef<HTMLElement>(null);
  const rightPane = useRef<HTMLElement>(null);
  const targetViewRef = useRef<StudentView>(initialView);
  const animRef = useRef<ReturnType<typeof animate> | null>(null);

  const sweep = useMotionValue(sideOf(initialView) === "right" ? SWEEP_RIGHT_PANE : SWEEP_LEFT_PANE);
  const bandTransform = useTransform(sweep, (v) => `skewX(12deg) translateX(${v}%)`);
  const innerTransform = useTransform(sweep, (v) => `translateX(${-v}%) skewX(-12deg)`);

  useMotionValueEvent(sweep, "change", (v) => {
    const crossed: Side = v < SWEEP_MID ? "right" : "left";
    setPaneSide((prev) => (prev === crossed ? prev : crossed));
  });

  useEffect(() => {
    const setInert = (el: HTMLElement | null, off: boolean) => {
      if (el) (el as HTMLElement & { inert: boolean }).inert = off;
    };
    setInert(leftPane.current, paneSide !== "left");
    setInert(rightPane.current, paneSide !== "right");
  }, [paneSide]);

  useEffect(() => () => animRef.current?.stop(), []);

  const go = useCallback(
    (next: StudentView) => {
      if (next === view) return;
      targetViewRef.current = next;
      const nextSide = sideOf(next);
      const instant =
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        window.matchMedia("(max-width: 767px)").matches;

      window.history.replaceState(null, "", STUDENT_PATH[next]);
      setView(next);

      const focusTarget = () => {
        const pane = nextSide === "left" ? leftPane.current : rightPane.current;
        pane?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus({ preventScroll: true });
      };

      if (instant) {
        animRef.current?.stop();
        sweep.set(nextSide === "right" ? SWEEP_RIGHT_PANE : SWEEP_LEFT_PANE);
        setPaneSide(nextSide);
        window.setTimeout(focusTarget, 20);
        return;
      }

      const targetSweep = nextSide === "right" ? SWEEP_RIGHT_PANE : SWEEP_LEFT_PANE;
      animRef.current = animate(sweep, targetSweep, {
        ...SPRING_BLADE,
        onComplete: () => {
          if (targetViewRef.current === next) {
            setPaneSide(nextSide);
            focusTarget();
          }
        },
      });
    },
    [view, sweep],
  );

  return (
    <div className="auth-stage flex min-h-dvh flex-col items-center justify-center px-3 py-5 sm:px-4 sm:py-6">
      <div className="mb-4 text-center sm:mb-5">
        <div className="auth-brand">
        <Image
          src="/logo.png"
          alt="Infonis logo"
          width={48}
          height={48}
          unoptimized
          className="mx-auto mb-2.5 h-12 w-12 rounded-xl shadow-md"
        />
        <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-brand-300/80 sm:text-[11px] sm:tracking-[0.3em]">
          Infonis Test Platform
        </p>
        </div>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:mt-2 sm:text-4xl">
          Student{" "}
          <span className="bg-gradient-to-r from-brand-300 to-amber-300 bg-clip-text text-transparent">
            {view === "signup" ? "sign up" : "sign in"}
          </span>
        </h1>
      </div>

      <div className="w-full max-w-4xl">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_SOFT}
          className="auth"
          data-mode={paneSide === "right" ? "admin" : "student"}
        >
          {/* Sweeping diagonal blade (desktop only, non-blocking pointer-events-none) */}
          <motion.div
            className="auth__band pointer-events-none"
            style={{ transform: bandTransform }}
            aria-hidden={paneSide === sideOf(view) ? undefined : true}
          >
            <span className="auth__edge auth__edge--lead" />
            <span className="auth__edge auth__edge--trail" />
            <motion.div className="auth__inner" style={{ transform: innerTransform }}>
              <div className="auth__page">
                <motion.div
                  initial={false}
                  animate={{ opacity: view === "signin" ? 1 : 0, y: view === "signin" ? "-50%" : "-46%" }}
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
                  animate={{ opacity: view === "signup" ? 1 : 0, y: view === "signup" ? "-50%" : "-46%" }}
                  transition={SPRING_UI}
                  className="auth__copy auth__copy--admin"
                >
                  <BladeCopy
                    kicker="Student portal"
                    line="Join the"
                    accent="exam."
                    text="Enter your name, email, roll number, and batch to unlock assigned tests immediately."
                  />
                </motion.div>
              </div>
            </motion.div>
          </motion.div>

          {/* Mobile: animated 2-tab Student switcher (Sign in | Sign up) */}
          <div className="auth__tabs relative grid-cols-2 gap-1 border-b border-slate-200 bg-white/70 p-1.5" role="tablist">
            {(
              [
                { id: "signin", label: "Sign in" },
                { id: "signup", label: "Sign up" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={view === tab.id}
                onClick={() => go(tab.id)}
                className={`relative rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  view === tab.id ? "text-white" : "text-slate-600"
                }`}
              >
                {view === tab.id && (
                  <motion.span
                    layoutId="auth-mobile-tab"
                    transition={SPRING_UI}
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-brand-600 to-amber-500 shadow-sm"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Left pane: Student Sign in */}
          <motion.section
            ref={leftPane}
            initial={false}
            animate={{ opacity: paneSide === "left" ? 1 : 0, x: paneSide === "left" ? 0 : -14 }}
            transition={SPRING_UI}
            className={`auth__pane auth__pane--student ${paneSide === "left" ? "is-on" : "pointer-events-none"}`}
            aria-label="Student sign in"
          >
            <Heading title="Sign in" subtitle="Use your email and roll number (or date of birth) to start your test." />
            <StudentLoginForm active={paneSide === "left"} onSwitchToSignUp={() => go("signup")} />
          </motion.section>

          {/* Right pane: Student Sign up */}
          <motion.section
            ref={rightPane}
            initial={false}
            animate={{ opacity: paneSide === "right" ? 1 : 0, x: paneSide === "right" ? 0 : 14 }}
            transition={SPRING_UI}
            className={`auth__pane auth__pane--admin ${paneSide === "right" ? "is-on" : "pointer-events-none"}`}
            aria-label="Student sign up"
          >
            <Heading title="Create account" subtitle="You will sign in with your roll number and date of birth." />
            <StudentSignupForm onSwitchToSignIn={() => go("signin")} />
          </motion.section>
        </motion.div>
      </div>
    </div>
  );
}

function AdminAuthCard() {
  return (
    <div className="auth-stage flex min-h-dvh flex-col items-center justify-center px-3 py-5 sm:px-4 sm:py-6">
      <div className="mb-4 text-center sm:mb-5">
        <div className="auth-brand">
        <Image
          src="/logo.png"
          alt="Infonis logo"
          width={48}
          height={48}
          unoptimized
          className="mx-auto mb-2.5 h-12 w-12 rounded-xl shadow-md"
        />
        <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-brand-300/80 sm:text-[11px] sm:tracking-[0.3em]">
          Infonis Test Platform
        </p>
        </div>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:mt-2 sm:text-4xl">
          Admin <span className="bg-gradient-to-r from-brand-300 to-amber-300 bg-clip-text text-transparent">sign in</span>
        </h1>
      </div>

      <div className="w-full max-w-4xl">
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING_SOFT}
          className="auth"
          data-mode="admin"
        >
          <div
            className="auth__band pointer-events-none"
            style={{ transform: `skewX(12deg) translateX(${SWEEP_RIGHT_PANE}%)` }}
            aria-hidden
          >
            <span className="auth__edge auth__edge--lead" />
            <span className="auth__edge auth__edge--trail" />
            <div className="auth__inner" style={{ transform: `translateX(${-SWEEP_RIGHT_PANE}%) skewX(-12deg)` }}>
              <div className="auth__page">
                <div className="auth__copy auth__copy--admin" style={{ transform: "translateY(-50%)" }}>
                  <BladeCopy
                    kicker="Admin console"
                    line="Run the"
                    accent="exam."
                    text="Upload questions, publish tests and review every result in one place."
                  />
                </div>
              </div>
            </div>
          </div>

          <section className="auth__pane auth__pane--admin is-on" aria-label="Admin sign in">
            <Heading title="Admin sign in" subtitle="Enter your email and phone number." />
            <AdminLoginForm active />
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
