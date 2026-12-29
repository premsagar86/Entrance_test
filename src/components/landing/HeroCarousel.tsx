"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock, FileUp, ShieldCheck, Trophy, Users } from "lucide-react";
import { LANDING_SLIDES, SLIDE_DIRECTION, SLIDE_HOLD_MS, type AboutSlide, type FeatureSlide } from "@/components/landing/hero-slides";

const ICONS = { clock: Clock, shield: ShieldCheck, users: Users, trophy: Trophy, upload: FileUp };

/** Moving right = same slides walked in reverse order. */
const CAROUSEL = LANDING_SLIDES.filter((s) => !(s.kind === "about" && s.notInCarousel));
const SLIDES = SLIDE_DIRECTION === "left" ? CAROUSEL : [...CAROUSEL].reverse();
const N = SLIDES.length;

export function HeroCarousel() {
  // The track holds the slides plus a clone of the first one, so the loop can wrap without a visible jump.
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const vis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => {
      mq.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  const paused = hovered || hidden || reduced;

  // Rest on each slide, then move on.
  useEffect(() => {
    if (paused || !animate) return;
    const t = setTimeout(() => setIndex((i) => i + 1), SLIDE_HOLD_MS);
    return () => clearTimeout(t);
  }, [index, paused, animate]);

  const next = useCallback(() => {
    setAnimate(true);
    setIndex((i) => (i >= N ? 1 : i + 1));
  }, []);

  const prev = useCallback(() => {
    if (index > 0) {
      setAnimate(true);
      setIndex(index - 1);
      return;
    }
    // From the first slide, jump (unseen) to the clone, then slide back one.
    setAnimate(false);
    setIndex(N);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setAnimate(true);
        setIndex(N - 1);
      }),
    );
  }, [index]);

  const goTo = (i: number) => {
    setAnimate(true);
    setIndex(i);
  };

  const onTransitionEnd = () => {
    if (index !== N) return;
    setAnimate(false);
    setIndex(0);
    requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
  };

  const active = index % N;

  return (
    <div
      className="relative w-full overflow-hidden"
      role="region"
      aria-roledescription="carousel"
      aria-label="About INFONIS"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        setHovered(true);
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        setHovered(false);
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : prev)();
      }}
    >
      <div
        className={`flex ${animate ? "transition-transform duration-700 ease-[cubic-bezier(0.65,0,0.35,1)]" : ""}`}
        style={{ transform: `translateX(-${index * 100}%)` }}
        onTransitionEnd={onTransitionEnd}
        aria-live={paused ? "polite" : "off"}
      >
        {[...SLIDES, SLIDES[0]].map((s, i) => (
          <div
            key={i}
            className="h-[clamp(620px,88svh,800px)] w-full shrink-0 grow-0 basis-full lg:h-[min(82svh,760px)] lg:min-h-[540px]"
            role="group"
            aria-roledescription="slide"
            aria-label={`${(i % N) + 1} of ${N}`}
            aria-hidden={i % N !== active || (i === N && index !== N)}
            inert={i !== index}
          >
            {s.kind === "feature" ? <Feature slide={s} first={i === 0} /> : <About slide={s} />}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={prev}
        aria-label="Previous slide"
        className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-800 shadow-md backdrop-blur transition hover:bg-white sm:flex"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={next}
        aria-label="Next slide"
        className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-slate-800 shadow-md backdrop-blur transition hover:bg-white sm:flex"
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-2">
        {SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`Go to slide ${i + 1}`}
            aria-current={i === active}
            className="group flex h-6 items-center"
          >
            <span className={`block h-2 rounded-full transition-all ${i === active ? "w-7 bg-brand-600" : "w-2 bg-slate-400/70 group-hover:bg-slate-500"}`} />
          </button>
        ))}
      </div>

      {!reduced && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-black/5">
          <div
            key={index}
            className="h-full origin-left bg-brand-600/80"
            style={{
              animation: `hero-progress ${SLIDE_HOLD_MS}ms linear forwards`,
              animationPlayState: paused ? "paused" : "running",
              animationDelay: "0ms",
            }}
          />
        </div>
      )}

    </div>
  );
}

function Feature({ slide, first }: { slide: FeatureSlide; first: boolean }) {
  const Icon = ICONS[slide.icon];
  if (slide.image && slide.posterAlt) {
    return (
      <div className="relative h-full overflow-hidden bg-slate-950">
        {/* Blurred copy fills the space around the poster so nothing has to be cropped. */}
        <Image src={slide.image} alt="" aria-hidden fill sizes="10vw" className="scale-110 object-cover opacity-60 blur-2xl" />
        <Image src={slide.image} alt={slide.posterAlt} fill sizes="100vw" priority={first} className="object-contain" />
      </div>
    );
  }
  if (slide.image) {
    return (
      <div className="relative flex h-full items-end overflow-hidden bg-slate-950 text-white">
        {slide.showWhole && <Image src={slide.image} alt="" aria-hidden fill sizes="10vw" className="scale-110 object-cover opacity-60 blur-2xl" />}
        <Image src={slide.image} alt="" fill sizes="100vw" priority={first} className={`object-center ${slide.showWhole ? "object-contain" : "object-cover"}`} />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent" />
        <div className="relative mx-auto w-full max-w-6xl px-6 pb-14 sm:px-10 sm:pb-16">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">{slide.eyebrow}</p>
          <h2 className="mt-2 max-w-3xl text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">{slide.title}</h2>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-200 sm:text-lg">{slide.text}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="relative flex h-full items-center overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-brand-700 text-white">
      <div aria-hidden className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 left-1/4 h-80 w-80 rounded-full bg-amber-400/20 blur-3xl" />
      <Icon aria-hidden className="absolute right-[8%] top-1/2 hidden h-64 w-64 -translate-y-1/2 text-white/10 md:block lg:h-80 lg:w-80" strokeWidth={1} />
      <div className="relative mx-auto w-full max-w-6xl px-6 pb-16 sm:px-10">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-300">{slide.eyebrow}</p>
        <h2 className="mt-4 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">{slide.title}</h2>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-200 sm:text-xl">{slide.text}</p>
      </div>
    </div>
  );
}

function About({ slide }: { slide: AboutSlide }) {
  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)] bg-gradient-to-br from-orange-50 via-white to-amber-50 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:grid-rows-1">
      {/* Small portrait with position and role underneath */}
      <div className="flex flex-col items-center justify-center px-6 pb-2 pt-5 lg:pb-12 lg:pt-6">
        <div className="relative aspect-[4/5] w-24 overflow-hidden rounded-2xl bg-slate-800 shadow-[0_20px_50px_-25px_rgba(234,88,12,0.6)] ring-2 ring-white sm:w-28 lg:w-56 lg:rounded-3xl">
          <Image src={slide.image} alt={slide.imageAlt} fill sizes="(min-width: 1024px) 224px, 112px" className="object-cover object-top" />
        </div>
        <p className="mt-3 text-center">
          <span className="block text-base font-bold text-slate-900 lg:text-lg">{slide.person}</span>
          <span className="block text-sm font-medium text-brand-700">{slide.position}</span>
          <span className="text-xs text-slate-500">{slide.role}</span>
        </p>
      </div>
      <div className="flex min-h-0 flex-col px-5 pb-12 pt-2 sm:px-10 lg:justify-center lg:pb-14 lg:pl-4 lg:pr-16 lg:pt-6">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-600">{slide.eyebrow}</p>
        <h2 className="mt-2 text-lg font-extrabold leading-tight tracking-tight text-slate-900 sm:text-2xl lg:text-3xl">{slide.tagline}</h2>
        <div
          tabIndex={0}
          aria-label={`${slide.person}'s message`}
          className="mt-3 min-h-0 space-y-3 overflow-y-auto overscroll-contain pr-2 text-[13px] leading-relaxed text-slate-600 sm:text-sm lg:max-h-[55%] lg:text-base"
        >
          {slide.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <p className="font-semibold text-slate-900">{slide.closing}</p>
        </div>
      </div>
    </div>
  );
}
