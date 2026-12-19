import type { Metadata } from "next";
import { getViewerProfile } from "@/lib/backend";
import { Navbar } from "@/components/landing/Navbar";
import type { Viewer } from "@/components/landing/viewer";
import { Footer } from "@/components/landing/Sections";
import { AboutSlider } from "@/components/landing/AboutSlider";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About us | Infonis",
  description: "Meet the people behind Infonis and read their messages to aspirants.",
};

export default async function AboutPage() {
  const viewer: Viewer = (await getViewerProfile())?.role ?? null;
  return (
    <div className="landing lp-bg min-h-screen">
      <Navbar viewer={viewer} />
      <main>
        <AboutSlider />
      </main>
      <Footer />
    </div>
  );
}
