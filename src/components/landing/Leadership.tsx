import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/landing/Reveal";
import { LANDING_SLIDES, type AboutSlide } from "@/components/landing/hero-slides";

const LEADERS = LANDING_SLIDES.filter((s): s is AboutSlide => s.kind === "about");

/** Short "meet the team" teaser. Full messages live on /about. */
export function Leadership() {
  return (
    <section className="py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="inline-flex rounded-full bg-brand-100 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">Leadership</p>
              <h2 className="mt-3 max-w-xl text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">The people behind Infonis</h2>
            </div>
            <Link href="/about" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 underline-offset-4 hover:underline">
              About us <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Reveal>
        <div className={`mt-8 grid gap-5 ${LEADERS.length > 1 ? "md:grid-cols-2" : "max-w-xl"}`}>
          {LEADERS.map((l, i) => (
            <Reveal key={l.id} delay={i * 90}>
              <Link href={`/about#${l.id}`} className="card-hover flex h-full items-center gap-5 rounded-3xl border border-orange-100 bg-surface p-5 sm:gap-6 sm:p-6">
                <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-2xl bg-slate-800 ring-2 ring-white sm:w-32">
                  <Image src={l.image} alt={`${l.person}, ${l.position}`} fill sizes="128px" className="object-cover object-top" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold text-slate-900">{l.person}</p>
                  <p className="text-sm font-semibold text-brand-700">{l.position}</p>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">&ldquo;{l.tagline}&rdquo;</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-slate-900">
                    Read message <ArrowRight className="h-4 w-4 text-brand-600" />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
