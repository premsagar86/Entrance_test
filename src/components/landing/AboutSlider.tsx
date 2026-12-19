"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HERO_SLIDES, type AboutSlide } from "@/components/landing/hero-slides";

const LEADERS = HERO_SLIDES.filter((s): s is AboutSlide => s.kind === "about");
const IDS = LEADERS.map((l) => l.id);
const N = IDS.length;

/** Full-screen About slides: one per leader (CEO, then Executive Director). Manual navigation, since the messages are long. */
export function AboutSlider() {
  const [index, setIndex] = useState(0);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback((i: number) => setIndex(Math.max(0, Math.min(N - 1, i))), []);

  // Open the slide named in the URL hash (e.g. /about#ceo).
  useEffect(() => {
    const sync = () => {
      const i = IDS.indexOf(window.location.hash.slice(1));
      if (i >= 0) setIndex(i);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(N - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    history.replaceState(null, "", `#${IDS[index]}`);
  }, [index]);

  return (
    <div
      className="relative w-full overflow-hidden"
      role="region"
      aria-roledescription="carousel"
      aria-label="About Infonis"
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        const s = touch.current;
        touch.current = null;
        if (!s) return;
        const dx = e.changedTouches[0].clientX - s.x;
        const dy = e.changedTouches[0].clientY - s.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="flex transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.35,1)]" style={{ transform: `translateX(-${index * 100}%)` }}>
        {IDS.map((id, i) => (
          <div
            key={id}
            id={id}
            className="h-[max(calc(100svh-4rem),560px)] w-full shrink-0 grow-0 basis-full"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${N}`}
            inert={i !== index}
          >
            <Leader slide={LEADERS[i]} />
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => go(index - 1)}
        disabled={index === 0}
        aria-label="Previous slide"
        className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md backdrop-blur transition hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:left-4"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={() => go(index + 1)}
        disabled={index === N - 1}
        aria-label="Next slide"
        className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md backdrop-blur transition hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:right-4"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
        {IDS.map((id, i) => (
          <button key={id} type="button" onClick={() => go(i)} aria-label={`Go to slide ${i + 1}`} aria-current={i === index} className="group flex h-6 items-center">
            <span className={`block h-2 rounded-full transition-all ${i === index ? "w-7 bg-brand-600" : "w-2 bg-slate-400/70 group-hover:bg-slate-500"}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Leader({ slide: l }: { slide: AboutSlide }) {
  return (
    <div className="h-full overflow-y-auto overscroll-contain bg-gradient-to-br from-orange-50 via-white to-amber-50">
      <div className="mx-auto flex min-h-full max-w-5xl items-center px-5 pb-14 pt-8 sm:px-16">
        <div className="flow-root w-full">
          {/* Small portrait pinned to the top-right corner; the message wraps around it. */}
          <figure className="float-right mb-3 ml-4 w-28 text-center sm:ml-8 sm:w-36 lg:w-44">
            <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-slate-800 shadow-md ring-2 ring-white">
              <Image src={l.image} alt={`${l.person}, ${l.position} of INFONIS`} fill sizes="(min-width: 1024px) 176px, (min-width: 640px) 144px, 112px" className="object-cover object-top" />
            </div>
            <figcaption className="mt-2 leading-tight">
              <span className="block text-sm font-bold text-slate-900 sm:text-base">{l.person}</span>
              <span className="block text-xs font-semibold text-brand-700 sm:text-sm">{l.position}</span>
              <span className="text-[11px] text-slate-500 sm:text-xs">{l.role}</span>
            </figcaption>
          </figure>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600">{l.eyebrow.replace("About us · ", "")}</p>
          <h2 className="mt-2 text-xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl lg:text-4xl">{l.tagline}</h2>
          <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-slate-600 sm:space-y-4 sm:text-base lg:text-lg">
            {l.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <p className="font-semibold text-slate-900">{l.closing}</p>
          </div>
          <p className="mt-6 text-sm">
            <span className="block text-slate-500">Warm regards,</span>
            <span className="font-semibold text-slate-900">{l.person}</span>, {l.position}, {l.role}
          </p>
        </div>
      </div>
    </div>
  );
}
