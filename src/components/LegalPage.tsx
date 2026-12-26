import Link from "next/link";
import { getViewerProfile } from "@/lib/backend";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Sections";
import type { Viewer } from "@/components/landing/viewer";

export interface LegalSection {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Closing remark, shown after the list. */
  note?: string;
}

/** Shared layout for the public legal pages (/privacy and /terms). */
export async function LegalPage({
  title,
  intro,
  updated,
  sections,
  other,
}: {
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  const viewer: Viewer = (await getViewerProfile())?.role ?? null;
  return (
    <div className="landing lp-bg min-h-screen">
      <Navbar viewer={viewer} />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: {updated}</p>
        <p className="mt-4 max-w-3xl leading-relaxed text-slate-700">{intro}</p>

        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="hidden lg:sticky lg:top-24 lg:block">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">On this page</p>
            <ol className="mt-3 space-y-2 text-sm">
              {sections.map((s, i) => (
                <li key={s.title}>
                  <a href={`#section-${i + 1}`} className="text-slate-600 hover:text-brand-600">
                    {i + 1}. {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="divide-y divide-orange-100 rounded-3xl border border-orange-100 bg-surface px-5 sm:px-8">
          {sections.map((s, i) => (
            <section key={s.title} id={`section-${i + 1}`} className="scroll-mt-24 py-6">
              <h2 className="text-lg font-bold text-slate-900">
                {i + 1}. {s.title}
              </h2>
              {s.paragraphs?.map((p) => (
                <p key={p} className="mt-3 text-sm leading-relaxed text-slate-600">
                  {p}
                </p>
              ))}
              {s.bullets && (
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
                  {s.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              {s.note && <p className="mt-3 text-sm leading-relaxed text-slate-600">{s.note}</p>}
            </section>
          ))}
          </div>
        </div>

        <p className="mt-6 text-sm text-slate-600">
          See also our{" "}
          <Link href={other.href} className="font-semibold text-brand-700 underline underline-offset-4">
            {other.label}
          </Link>
          .
        </p>
      </main>
      <Footer />
    </div>
  );
}
