import Link from "next/link";
import {
  ArrowRight, BarChart3, FileUp, ListChecks, LogIn, Award, Rocket, ShieldCheck, TimerReset, Users, Zap, type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/ui";
import { Reveal } from "@/components/landing/Reveal";
import { portalHref, type Viewer } from "@/components/landing/viewer";

function Heading({ kicker, title, text, dark = false }: { kicker: string; title: string; text?: string; dark?: boolean }) {
  return (
    <div className="max-w-2xl">
      <p className={`inline-flex rounded-full px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] ${dark ? "bg-white/10 text-amber-300" : "bg-brand-100 text-brand-700"}`}>{kicker}</p>
      <h2 className={`mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1] ${dark ? "text-white" : "text-slate-900"}`}>{title}</h2>
      {text && <p className={`mt-4 text-base sm:text-lg ${dark ? "text-slate-300" : "text-slate-600"}`}>{text}</p>}
    </div>
  );
}

/* ------------------------------ How it works ------------------------------ */
const LANES: { role: string; blurb: string; steps: { icon: LucideIcon; title: string; text: string }[] }[] = [
  {
    role: "administrators",
    blurb: "Set it up once and let the platform run the exam.",
    steps: [
      { icon: FileUp, title: "Upload a paper", text: "PDF, DOCX, XLSX or TXT becomes a draft test." },
      { icon: ListChecks, title: "Review the key", text: "Correct any question or answer before publishing." },
      { icon: Rocket, title: "Publish and assign", text: "Set the window and duration, then assign students." },
    ],
  },
  {
    role: "students",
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
    <section id="how" className="relative scroll-mt-20 overflow-hidden bg-slate-900 py-16 text-white sm:py-24">
      <div aria-hidden className="absolute -left-24 top-0 h-80 w-80 rounded-full bg-brand-600/30 blur-3xl" />
      <div aria-hidden className="absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl" />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal><Heading dark kicker="How it works" title="From document to results in three steps" text="Each side gets a short, clear path. No marks to compile by hand." /></Reveal>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {LANES.map((lane, li) => (
            <Reveal key={lane.role} delay={li * 90}>
              <div className="h-full rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur sm:p-8">
                <p className="text-xl font-bold sm:text-2xl">For {lane.role}</p>
                <p className="mt-1 text-sm text-slate-400">{lane.blurb}</p>
                <ol className="mt-7 space-y-6">
                  {lane.steps.map((s, i) => (
                    <li key={s.title} className="flex gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-amber-400 font-mono text-lg font-bold text-white">{i + 1}</span>
                      <div>
                        <p className="flex items-center gap-2 font-semibold"><s.icon className="h-4 w-4 text-amber-300" />{s.title}</p>
                        <p className="mt-1 text-sm text-slate-300">{s.text}</p>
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
const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: TimerReset, title: "A timer students cannot reset", text: "The server owns the clock and answers autosave, so a refresh or dropped connection resumes with the time that is left." },
  { icon: FileUp, title: "Questions from documents", text: "Turn PDF, Word, Excel or text papers into a draft test, then review before publishing." },
  { icon: BarChart3, title: "Ranked results and export", text: "See every score in a ranked table, filter by batch and export to CSV." },
  { icon: Zap, title: "You control release", text: "Hold results and release them when you are ready." },
  { icon: ShieldCheck, title: "Secure and focused", text: "Correct answers stay on the server until release, with single-tab sessions and a 3-strike focus warning." },
  { icon: Users, title: "Built for scale", text: "Designed so 1000+ students can start together without waiting." },
];

export function Features() {
  const [lead, ...rest] = FEATURES;
  return (
    <section id="features" className="scroll-mt-20 py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal><Heading kicker="Why Infonis" title="Everything an exam day needs" text="Built around the moments that go wrong in online tests: dropped connections, clock tampering and slow marking." /></Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          <Reveal className="sm:col-span-2 lg:row-span-2">
            <article className="relative flex h-full min-h-[260px] flex-col justify-end overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-600 to-amber-500 p-6 text-white sm:p-8">
              <lead.icon aria-hidden className="absolute right-6 top-6 h-28 w-28 text-white/15 sm:h-40 sm:w-40" strokeWidth={1} />
              <h3 className="relative max-w-md text-2xl font-extrabold leading-tight sm:text-3xl">{lead.title}</h3>
              <p className="relative mt-3 max-w-md text-sm leading-relaxed text-orange-50 sm:text-base">{lead.text}</p>
            </article>
          </Reveal>
          {rest.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 70}>
              <article className="card-hover h-full rounded-3xl border border-orange-100 bg-surface p-5 sm:p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <f.icon className="h-5 w-5" />
                </span>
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
  ["I cannot sign in.", "Check you are using the registered email. After several failed attempts there is a short lockout. Contact your institute to confirm your details."],
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 bg-cream-100 py-16 sm:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        <Reveal><Heading kicker="FAQ" title="Questions, answered" text="Can't find it here? Your institute can confirm your registration details." /></Reveal>
        <Reveal delay={80}>
          <div className="divide-y divide-orange-100 rounded-3xl border border-orange-100 bg-surface px-5 sm:px-7">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-slate-900 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 transition group-open:rotate-45" aria-hidden>+</span>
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
    <section className="px-4 py-16 sm:px-6 sm:py-24">
      <Reveal>
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand-600 via-brand-600 to-amber-500 px-6 py-14 text-center text-white sm:px-12 sm:py-20">
          <div aria-hidden className="absolute -left-16 -top-16 h-64 w-64 rounded-full bg-white/15 blur-2xl" />
          <div aria-hidden className="absolute -bottom-20 right-0 h-72 w-72 rounded-full bg-brand-900/30 blur-3xl" />
          <h2 className="relative text-3xl font-extrabold tracking-tight sm:text-5xl">Ready for your next test?</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-orange-50 sm:text-lg">Students sign in to sit their tests. Administrators sign in to set them up.</p>
          <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            {viewer === null ? (
              <>
                <Link href="/login" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-7 text-sm font-semibold text-brand-800 transition hover:-translate-y-0.5 sm:w-auto">Student sign in <ArrowRight className="h-4 w-4" /></Link>
                <Link href="/signup" className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-white/50 px-7 text-sm font-semibold text-white transition hover:bg-white/10 sm:w-auto">Create account</Link>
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
  const link = "text-slate-300 transition hover:text-amber-300";
  return (
    <footer className="bg-slate-900 text-slate-300">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-400">Online entrance tests with server-enforced timing, autosave and instant results.</p>
        </div>
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">Explore</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/about" className={link}>About us</Link></li>
            <li><Link href="/#how" className={link}>How it works</Link></li>
            <li><Link href="/#features" className={link}>Features</Link></li>
            <li><Link href="/#faq" className={link}>FAQ</Link></li>
            <li><Link href="/help" className={link}>Help &amp; guides</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sign in</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/signup" className={link}>Student sign up</Link></li>
            <li><Link href="/login" className={link}>Student sign in</Link></li>
            <li><Link href="/admin/login" className={link}>Admin</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-slate-500">
        &copy; {new Date().getFullYear()} Infonis. Need access? Contact your institute to be registered.
        <nav aria-label="Legal" className="mt-2 flex justify-center gap-4">
          <Link href="/privacy" className={link}>Privacy Policy</Link>
          <Link href="/terms" className={link}>Terms and Conditions</Link>
        </nav>
      </div>
    </footer>
  );
}
