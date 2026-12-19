/**
 * All hero carousel content lives here. Edit text or swap image paths (files in /public/hero)
 * without touching the layout code.
 */

/** "left": slides travel to the left (next slide enters from the right). "right": the reverse. */
export const SLIDE_DIRECTION: "left" | "right" = "left";
/** How long each slide rests before moving on. */
export const SLIDE_HOLD_MS = 2800;
/** Slide travel time. Keep in sync with `duration-700` in HeroCarousel. */
export const SLIDE_MOVE_MS = 700;

export type FeatureSlide = {
  kind: "feature";
  id: string;
  eyebrow: string;
  title: string;
  text: string;
  icon: "clock" | "shield" | "users" | "trophy" | "upload";
  /** Optional background photo in /public/hero, e.g. "/hero/slide-1.jpg". Gradient is used when empty. */
  image?: string;
};

export type AboutSlide = {
  kind: "about";
  id: string;
  eyebrow: string;
  tagline: string;
  paragraphs: string[];
  closing: string;
  /** Person's name. */
  person: string;
  /** Position, e.g. "CEO". */
  position: string;
  role: string;
  image: string;
  imageAlt: string;
};

export type HeroSlide = FeatureSlide | AboutSlide;

export const HERO_SLIDES: HeroSlide[] = [
  {
    kind: "feature",
    id: "run-themselves",
    eyebrow: "Online entrance tests",
    title: "Exams that run themselves.",
    text: "Timed tests on any device, scored the moment you submit.",
    icon: "clock",
  },
  {
    kind: "feature",
    id: "fair-clock",
    eyebrow: "Fair for everyone",
    title: "One clock. Every student.",
    text: "The server keeps the time and autosave protects every answer.",
    icon: "shield",
  },
  {
    kind: "feature",
    id: "scale",
    eyebrow: "Built to scale",
    title: "A thousand students, one start.",
    text: "Everyone begins together and nobody waits in a queue.",
    icon: "users",
  },
  {
    kind: "feature",
    id: "ranks",
    eyebrow: "Instant results",
    title: "Know where you stand.",
    text: "Scores, detailed reports and live leaderboards right after the test.",
    icon: "trophy",
  },
  {
    kind: "feature",
    id: "upload",
    eyebrow: "For administrators",
    title: "From question paper to live test.",
    text: "Upload a document, review, publish and assign in minutes.",
    icon: "upload",
  },
  {
    kind: "about",
    id: "ceo",
    eyebrow: "About us · CEO's message",
    tagline: "Empowering Aspirations. Enabling Excellence.",
    paragraphs: [
      "Every aspirant has the potential to achieve extraordinary success. What makes the difference is practice with purpose and honest feedback.",
      "At INFONIS, we give students real exam conditions, instant results and clear analytics, so they can see where they stand, fix what is weak and improve every day.",
      "We do not just conduct examinations. We build a reliable, transparent and encouraging ecosystem where every test becomes a step towards excellence.",
    ],
    closing: "Believe in your potential. Practice with purpose. Turn your ambitions into reality.",
    person: "K R K Sharma",
    position: "CEO",
    role: "INFONIS",
    image: "/hero/ceo.jpeg",
    imageAlt: "CEO of INFONIS",
  },
  {
    kind: "about",
    id: "executive-director",
    eyebrow: "About us · Executive Director's message",
    tagline: "Turning Vision into Action. Transforming Learning through Technology.",
    paragraphs: [
      "Preparation is more than knowledge. It takes discipline, continuous evaluation and the confidence to perform under pressure.",
      "INFONIS brings together quality question papers, real-time exams, instant results and detailed performance reports, so every student knows exactly what to improve next.",
      "Assessment is not only about scores. It is about progress, growth and a clear direction. We are committed to reliability, fairness and innovation in everything we deliver.",
    ],
    closing: "Because every attempt teaches, every analysis improves, and every improvement brings success closer.",
    person: "Ambati Nishanth",
    position: "Executive Director",
    role: "INFONIS",
    image: "/hero/executive-director.jpg",
    imageAlt: "Executive Director of INFONIS",
  },
];
