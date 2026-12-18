import Link from "next/link";
import {
  ArrowRight, BarChart3, FileUp, Lock, Rocket, Save, ShieldCheck, TimerReset, Trophy, Users, Zap, ListChecks, LogIn, Award, type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/ui";
import { Reveal } from "@/components/landing/Reveal";
import { portalHref, type Viewer } from "@/components/landing/viewer";

function Heading({ kicker, title, text }: { kicker: string; title: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-600">{kicker}</p>
      <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-slate-600">{text}</p>}
    </div>
  );
}

function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
      <Icon className="h-5 w-5" />
    </span>
  );
}

/* ------------------------------- Trust strip ------------------------------ */
const FACTS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: TimerReset, title: "Server-timed", text: "A refresh cannot reset the clock." },
  { icon: Save, title: "Autosave", text: "Answers save as students go." },
  { icon: Lock, title: "One attempt", text: "A single attempt per test." },
  { icon: Users, title: "Built for scale", text: "Designed for 1000+ students at once." },
];

export function TrustStrip() {
  return (
    <section className="border-y border-orange-100 bg-white/60">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-8 px-4 py-8 sm:px-6 lg:grid-cols-4">
        {FACTS.map((f, i) => (
          <Reveal key={f.title} delay={i * 60}>
            <div className="flex items-start gap-3">
              <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">{f.title}</p>
                <p className="mt-0.5 text-sm text-slate-500">{f.text}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------ How it works ------------------------------ */
 const LANES: { role: string; blurb: string; steps: { icon: LucideIcon; title: string; text: string }[] }[] = [
  {
    role: "Admins",
    blurb: "Set it up once and let the platform run the exam.",
    steps: [
      { icon: FileUp, title: "Upload a paper", text: "PDF, DOCX, XLSX or TXT becomes a draft test." },
      { icon: ListChecks, title: "Review the key", text: "Correct any question or answer before publishing." },
      { icon: Rocket, title: "Publish and assign", text: "Set the window and duration, then assign students." },
    ],
  },
  {
    role: "Students",
    blurb: "A calm test screen and your results in one place.",
    steps: [
      { icon: LogIn, title: "Sign in", text: "Use your registered email with roll number or date of birth." },
      { icon: TimerReset, title: "Take the test", text: "Mark for review, jump around, answers autosave." },
      { icon: Award, title: "See your score", text: "Instant, unless your admin holds results for release." },
    ],
  },
]; 

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal><Heading kicker="How it works" title="From document to results in three steps" text="No marks to compile by hand. Each side gets a short, clear path." /></Reveal>
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {LANES.map((lane, li) => (
            <Reveal key={lane.role} delay={li * 90}>
              <div className="h-full rounded-3xl border border-orange-100 bg-surface p-6 sm:p-8">
                <p className="text-xl font-bold text-slate-900">For {lane.role.toLowerCase()}</p>
                <p className="mt-1 text-sm text-slate-500">{lane.blurb}</p>
                <ol className="mt-6 space-y-5">
                  {lane.steps.map((s, i) => (
                    <li key={s.title} className="flex gap-4">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 font-mono text-sm font-bold text-white">{i + 1}</span>
                      <div>
                        <p className="font-semibold text-slate-900">{s.title}</p>
                        <p className="mt-0.5 text-sm text-slate-600">{s.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------- Features -------------------------------- */
const SMALL: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: FileUp, title: "Questions from documents", text: "Turn PDF, Word, Excel or text papers into a draft test." },
  { icon: ShieldCheck, title: "Secure by design", text: "Correct answers never leave the server before release. Logins are rate limited and admins verify with a one-time code." },
  { icon: Zap, title: "You control release", text: "Hold results and release them when you are ready." },
  { icon: ShieldCheck, title: "Focus and tab lock", text: "A single-tab session with fullscreen on desktop and a 3-strike warning." },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 bg-cream-100 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal><Heading kicker="Why Infonis" title="Everything an exam day needs" text="Built around the moments that go wrong in online tests: connection drops, clock tampering and slow marking." /></Reveal>
        <div className="mt-12 grid gap-5 lg:grid-cols-2">
          <Reveal>
            <article className="h-full rounded-3xl border border-orange-100 bg-surface p-7">
              <IconBox icon={TimerReset} />
              <h3 className="mt-5 text-xl font-semibold text-slate-900">A timer students cannot reset</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">The server owns the clock and the test auto-submits at zero, capped by the closing window. Answers autosave, so a refresh or dropped connection resumes with the time that is left.</p>
              <div className="mt-6 flex items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3" aria-hidden>
                <span className="font-mono text-sm font-semibold text-brand-700">12:45</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white"><div className="h-full w-[58%] rounded-full bg-brand-500" /></div>
                <span className="font-mono text-xs text-slate-500">saved</span>
              </div>
            </article>
          </Reveal>
          <Reveal delay={90}>
            <article className="h-full rounded-3xl border border-orange-100 bg-surface p-7">
              <IconBox icon={BarChart3} />
              <h3 className="mt-5 text-xl font-semibold text-slate-900">Ranked results and export</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">See every student&apos;s score in a ranked table, drill into answers, filter by batch and export to CSV.</p>
              <div className="mt-6 divide-y divide-orange-100 rounded-2xl border border-orange-100 text-sm" aria-hidden>
                {[["1", "Student A", "46/50"], ["2", "Student B", "44/50"], ["3", "Student C", "41/50"]].map(([r, n, s]) => (
                  <div key={r} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-50 font-mono text-xs font-bold text-brand-600">{r === "1" ? <Trophy className="h-3.5 w-3.5" /> : r}</span>
                    <span className="flex-1 text-slate-800">{n}</span>
                    <span className="font-mono font-semibold text-slate-900">{s}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-right font-mono text-[10px] uppercase tracking-wider text-slate-400">Sample data</p>
            </article>
          </Reveal>
        </div>
        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SMALL.map((f, i) => (
            <Reveal key={f.title} delay={i * 70}>
              <article className="h-full rounded-2xl border border-orange-100 bg-surface p-5">
                <IconBox icon={f.icon} />
                <h3 className="mt-4 font-semibold text-slate-900">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------- FAQ ---------------------------------- */
const FAQ: [string, string][] = [
  ["How do students get an account?", "Students sign up with details your institute has registered, then sign in with their email and roll number or date of birth."],
  ["How many times can a student take a test?", "Once. The timer starts when they press Start and cannot be paused."],
  ["What if the internet drops or the page is refreshed?", "Answers autosave. Reopening the test continues with the time that is left."],
  ["When are results shown?", "Straight after submitting, unless the admin chooses to hold them. Held results appear once released."],
  ["Which question files can be uploaded?", "PDF, DOCX, XLSX and TXT. Extracted questions land in a draft test that the admin reviews before publishing."],
  ["I cannot sign in.", "Check you are using the registered email. After several failed attempts there is a short lockout. Contact your institute to confirm your details."],
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <Reveal><Heading kicker="FAQ" title="Questions, answered" /></Reveal>
        <Reveal delay={80}>
          <div className="mt-10 divide-y divide-orange-100 rounded-2xl border border-orange-100 bg-surface px-4 sm:px-6">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 transition group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* -------------------------------- Final CTA ------------------------------- */
export function FinalCta({ viewer }: { viewer: Viewer }) {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24">
      <Reveal>
        <div className="rounded-3xl bg-brand-900 px-6 py-14 text-center text-white sm:px-12">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Ready for your next test?</h2>
          <p className="mx-auto mt-3 max-w-xl text-brand-100">Students sign in to sit their tests. Administrators sign in to set them up.</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {viewer === null ? (
              <>
                <Link href="/login" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-7 text-sm font-semibold text-brand-800 transition hover:-translate-y-0.5 hover:bg-brand-50 sm:w-auto">Student sign in <ArrowRight className="h-4 w-4" /></Link>
                <Link href="/admin/login" className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-white/30 px-7 text-sm font-semibold text-white transition hover:bg-white/10 sm:w-auto">Admin sign in</Link>
              </>
            ) : (
              <Link href={portalHref(viewer)} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-7 text-sm font-semibold text-brand-800 transition hover:-translate-y-0.5">Open my portal <ArrowRight className="h-4 w-4" /></Link>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* --------------------------------- Footer --------------------------------- */
export function Footer() {
  return (
    <footer className="border-t border-orange-200/70 bg-cream-100">
      <div className="mx-auto flex max-w-6xl flex-wrap items-start justify-between gap-8 px-4 py-10 sm:px-6">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-slate-500">Online entrance tests with server-enforced timing, autosave and instant results.</p>
        </div>
        <div className="flex flex-wrap gap-10 text-sm sm:gap-16">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">Explore</p>
            <ul className="mt-3 space-y-2 text-slate-600">
              <li><a href="#how" className="hover:text-brand-600">How it works</a></li>
              <li><a href="#features" className="hover:text-brand-600">Features</a></li>
              <li><a href="#faq" className="hover:text-brand-600">FAQ</a></li>
              <li><Link href="/help" className="hover:text-brand-600">Help &amp; guides</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sign in</p>
            <ul className="mt-3 space-y-2 text-slate-600">
              <li><Link href="/signup" className="hover:text-brand-600">Student sign up</Link></li>
              <li><Link href="/login" className="hover:text-brand-600">Student sign in</Link></li>
              <li><Link href="/admin/login" className="hover:text-brand-600">Admin</Link></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-orange-200/70 py-4 text-center text-xs text-slate-500">Need access? Contact your institute to be registered.</div>
    </footer>
  );
}
