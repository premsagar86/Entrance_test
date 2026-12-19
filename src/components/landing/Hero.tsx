import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SpringIn } from "@/components/motion";
import { HeroCarousel } from "@/components/landing/HeroCarousel";
import { portalHref, portalLabel, type Viewer } from "@/components/landing/viewer";

const CTA = "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-amber-500 px-7 text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(234,88,12,0.7)] transition hover:-translate-y-0.5";

export function Hero({ viewer }: { viewer: Viewer }) {
  return (
    <section>
      <HeroCarousel />
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-8 sm:flex-row sm:justify-center sm:gap-8 sm:px-6">
        {/* <SpringIn y={12} className="flex flex-col items-center gap-3 sm:flex-row sm:gap-6">
          {viewer === null ? (
            <>
              <Link href="/login" className={CTA}>
                Student sign in <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/signup" className="text-sm font-semibold text-slate-700 underline-offset-4 transition hover:text-brand-600 hover:underline">
                New here? Sign up
              </Link>
              <p className="text-sm text-slate-500">
                Running the exam?{" "}
                <Link href="/admin/login" className="font-semibold text-brand-700 underline-offset-4 hover:underline">
                  Admin sign in
                </Link>
              </p> 
            </>
          ) : (
            <Link href={portalHref(viewer)} className={CTA}>
              {portalLabel(viewer)} <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </SpringIn>*/}
      </div>
    </section>
  );
}
