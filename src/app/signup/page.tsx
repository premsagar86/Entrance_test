import { AuthExperience } from "@/components/auth/AuthExperience";

export const dynamic = "force-dynamic";

export default function StudentSignupPage() {
  return (
    <AuthExperience
      initial="student"
      initialStudentTab="signup"
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? ""}
    />
  );
}
