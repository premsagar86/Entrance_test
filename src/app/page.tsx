import type { Metadata } from "next";
import { getViewerProfile } from "@/lib/backend";
import { Navbar } from "@/components/landing/Navbar";
import type { Viewer } from "@/components/landing/viewer";
import { Hero } from "@/components/landing/Hero";
import { Leadership } from "@/components/landing/Leadership";
import { Faq, FinalCta, Features, Footer, HowItWorks } from "@/components/landing/Sections";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Infonis: online aptitude tests, timed and scored instantly",
  description: "Run fair, timed aptitude tests with server-enforced timers, autosave and instant results. Sign in as a student or administrator.",
};

export default async function Home() {
  const viewer: Viewer = (await getViewerProfile())?.role ?? null;
  return (
    <div className="landing lp-bg min-h-screen">
      <Navbar viewer={viewer} />
      <main>
        <Hero viewer={viewer} />
        <Leadership />
        <HowItWorks />
        <Features />
        <Faq />
        <FinalCta viewer={viewer} />
      </main>
      <Footer />
    </div>
  );
}
