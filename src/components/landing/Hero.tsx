import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { SpringIn } from "@/components/motion";
import { portalHref, portalLabel, type Viewer } from "@/components/landing/viewer";

export function Hero({ viewer }: { viewer: Viewer }) {
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pb-28 lg:pt-20">
        <div>
          <SpringIn y={16}>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-600">Online entrance tests</p>
          </SpringIn>
          <SpringIn y={18} delay={0.06}>
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.05] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Timed tests that run themselves.{" "}
              <span className="text-brand-600">Results the moment they finish.</span>
            </h1>
          </SpringIn>
          <SpringIn y={18} delay={0.12}>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
              Upload a question paper, publish a test and let registered students sit it on any device. The server keeps the clock, answers autosave, and scoring is instant.
            </p>
          </SpringIn>
          <SpringIn y={18} delay={0.18} className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            {viewer === null ? (
              <>
                <Link href="/login" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-amber-500 px-7 text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(234,88,12,0.7)] transition hover:-translate-y-0.5">
                  Student sign in <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/signup" className="inline-flex h-12 items-center justify-center px-2 text-sm font-semibold text-slate-700 underline-offset-4 transition hover:text-brand-600 hover:underline">
                  New here? Sign up
                </Link>
              </>
            ) : (
              <Link href={portalHref(viewer)} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-amber-500 px-7 text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(234,88,12,0.7)] transition hover:-translate-y-0.5">
                {portalLabel(viewer)} <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </SpringIn>
          {viewer === null && (
            <SpringIn y={12} delay={0.24}>
              <p className="mt-5 text-sm text-slate-500">
                Running the exam?{" "}
                <Link href="/admin/login" className="font-semibold text-brand-700 underline-offset-4 hover:underline">Admin sign in</Link>
              </p>
            </SpringIn>
          )}
        </div>
        <ProductMock />
      </div>
    </section>
  );
}

/** Illustrative test-runner screen built from HTML/CSS (sample content, not live data). */
function ProductMock() {
  const palette = ["a", "a", "a", "c", "a", "m", "a", "a", "u", "u", "u", "u"];
  const tone: Record<string, string> = { a: "bg-emerald-500 text-white", c: "bg-brand-600 text-white ring-4 ring-brand-200", m: "bg-amber-400 text-amber-950", u: "bg-slate-100 text-slate-500" };
  return (
    <SpringIn y={22} delay={0.15} className="relative mx-auto w-full max-w-lg">
      <div aria-hidden className="relative rounded-3xl border border-orange-100 bg-surface p-5 shadow-[0_30px_80px_-35px_rgba(234,88,12,0.5)] sm:p-6">
        <div className="flex items-center justify-between border-b border-orange-100 pb-4">
          <span className="font-mono text-xs text-slate-500">Quantitative Aptitude</span>
          <span className="flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 font-mono text-sm font-semibold text-amber-800">
            <Clock className="h-3.5 w-3.5" /> 12:45
          </span>
        </div>
        <p className="mt-5 font-mono text-[11px] font-semibold uppercase tracking-wider text-brand-600">Question 6 of 12</p>
        <p className="mt-2 text-base font-semibold leading-snug text-slate-900">A train covers 120 km in 2 hours. What is its average speed?</p>
        <ul className="mt-4 space-y-2.5">
          {["40 km/h", "60 km/h", "80 km/h", "90 km/h"].map((o, i) => (
            <li key={o} className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 text-sm ${i === 1 ? "border-brand-500 bg-brand-50 font-medium text-brand-700" : "border-slate-200 text-slate-600"}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-bold ${i === 1 ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300"}`}>{"ABCD"[i]}</span>
              {o}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex items-center justify-between gap-4">
          <div className="grid grid-cols-6 gap-1.5">
            {palette.map((p, i) => (
              <span key={i} className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-semibold ${tone[p]}`}>
                {i + 1}
              </span>
            ))}
          </div>
          <span className="inline-flex h-9 items-center rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white">Next</span>
        </div>
        <p className="mt-4 text-center font-mono text-[10px] uppercase tracking-wider text-slate-400">Sample screen</p>
      </div>
    </SpringIn>
  );
}
