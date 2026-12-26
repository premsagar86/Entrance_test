import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/LegalPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms and Conditions | Infonis",
  description: "The rules for using the Infonis test platform.",
};

// The exam rules here mirror the app's behaviour (single attempt, server timer, tab warnings).
const SECTIONS: LegalSection[] = [
  {
    title: "Who can use the service",
    paragraphs: [
      "The service is for students and administrators of participating institutes. If you are under 18, you need the permission of a parent, guardian or your institute.",
    ],
  },
  {
    title: "Your account",
    bullets: [
      "Give true details when you sign up, and only sign up for yourself.",
      "Keep your sign-in details private. You are responsible for activity on your account.",
      "Signing in on another device or browser ends your earlier session.",
      "Tell your institute if you think someone else has used your account.",
    ],
  },
  {
    title: "Taking tests",
    bullets: [
      "Each test can be attempted once.",
      "The timer starts when you press Start, is kept by our server and cannot be paused.",
      "Answers save automatically. When time runs out, the test is submitted with the answers that were saved.",
      "If a test has tab-switch protection, leaving the test screen gives a warning. After more than three warnings the test is submitted automatically.",
      "You are responsible for having a working device and internet connection.",
    ],
  },
  {
    title: "Conduct",
    paragraphs: ["You must not:"],
    bullets: [
      "Take a test for someone else or let someone take yours.",
      "Get unauthorised help during a test.",
      "Copy, record or share questions or answers.",
      "Try to get around the timer or monitoring, access other people's data, or disrupt the service.",
    ],
  },
  {
    title: "Results",
    paragraphs: [
      "Scores are calculated from the answer key set by your institute, which also decides when results and answers are shown. Raise questions about marks with your institute. Your institute may delete or reset an attempt, or act on a breach of these terms.",
    ],
  },
  {
    title: "Content",
    paragraphs: [
      "Test questions, explanations and the platform itself belong to their respective owners. You may use them only to take part in your tests. Institutes must have the right to upload the material they add.",
    ],
  },
  {
    title: "Availability and liability",
    paragraphs: [
      "We work to keep the service running, especially during exams, but it is provided as it is and may be interrupted. To the extent the law allows, we are not liable for indirect losses, or for problems caused by your device or connection.",
    ],
  },
  {
    title: "Suspension",
    paragraphs: ["Access may be suspended or removed if these terms are broken or to protect the service and other users."],
  },
  {
    title: "Changes and contact",
    paragraphs: [
      "We may update these terms and will post the new version here with a new date. Continuing to use the service means you accept it. For questions, contact your institute.",
    ],
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      intro="These terms are the rules for using the Infonis test platform. By creating an account or using the service, you agree to them."
      updated="26 December 2026"
      sections={SECTIONS}
      other={{ href: "/privacy", label: "Privacy Policy" }}
    />
  );
}
