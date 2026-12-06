import { AuthExperience } from "@/components/auth/AuthExperience";

export const dynamic = "force-dynamic";

export default function StudentLoginPage() {
  return <AuthExperience initial="student" turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? ""} />;
}
