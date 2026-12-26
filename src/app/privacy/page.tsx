import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/LegalPage";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy | Infonis",
  description: "What information Infonis collects, why, who can see it and the choices you have.",
};

// Every statement here describes how the app behaves. Update it when data handling changes.
const SECTIONS: LegalSection[] = [
  {
    title: "Information we collect",
    bullets: [
      "Student details: name, email address, roll number, date of birth, year, batch or section, and college. You enter these when you sign up, or your institute adds them.",
      "Administrator details: name, email address, phone number and college.",
      "Exam activity: when you start and submit a test, the answers you save, your score, and your result history.",
      "Exam monitoring: while a test is open we record when you switch tabs, leave the window, exit full screen or open the test in a second tab.",
      "Technical data: your IP address, used to limit repeated sign-in and sign-up attempts, and a log of actions such as sign-ins and test starts.",
      "Documents that administrators upload to create tests.",
    ],
    paragraphs: ["We do not use your camera, microphone or location, and we do not take payments."],
  },
  {
    title: "How we use it",
    bullets: [
      "To create your account and sign you in.",
      "To assign tests, time them, save your answers and calculate scores.",
      "To show results and rankings to you and your institute.",
      "To keep exams fair and protect the service from misuse.",
    ],
    paragraphs: ["We do not sell your information or use it for advertising."],
  },
  {
    title: "Who can see it",
    bullets: [
      "Your institute's administrators can see your details, attempts, scores and exam monitoring records, and can export them.",
      "Platform administrators, who run the service and manage institute accounts.",
      "Service providers that host the application, database and files for us.",
      "When an administrator uploads a question document, its contents may be processed by Google's Gemini service to read the questions. Student records are not sent to it.",
      "Authorities, where the law requires it.",
    ],
    paragraphs: [
      "Some result pages link to explanation videos on YouTube. If you open one, YouTube's own privacy policy applies.",
    ],
  },
  {
    title: "Cookies and browser storage",
    paragraphs: [
      "We use a sign-in cookie that is required for the service to work. It expires after a few hours.",
      "Your browser also stores answers that have not yet reached the server, so a dropped connection does not lose them, along with small settings used to run the test screen. We do not use advertising or analytics cookies.",
    ],
  },
  {
    title: "How we protect it",
    paragraphs: [
      "Your date of birth is stored as a one-way keyed code rather than as the date itself. Sign-in cookies cannot be read by page scripts, and access to records is limited by role. No online service can promise complete security.",
    ],
  },
  {
    title: "How long we keep it",
    paragraphs: [
      "Accounts, attempts, results and activity logs are kept until they are deleted by your institute or the platform administrators. There is no automatic deletion date for them. Expired sign-in sessions and sign-in limit records are cleared periodically.",
    ],
  },
  {
    title: "Your choices and rights",
    paragraphs: [
      "You can ask to see, correct or delete your information. Contact your institute, which manages your records and can act on your request or pass it to the platform administrators. Depending on the law where you live, you may have further rights.",
      "If you are under 18, use the service only with the permission of a parent, guardian or your institute.",
    ],
  },
  {
    title: "Changes to this policy",
    paragraphs: ["If we change this policy we will post the new version here and update the date above."],
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="This policy explains what information the Infonis test platform collects, why we collect it, who can see it and what you can ask us to do with it."
      updated="26 December 2026"
      sections={SECTIONS}
      other={{ href: "/terms", label: "Terms and Conditions" }}
    />
  );
}
