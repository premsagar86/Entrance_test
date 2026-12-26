const LINK = "font-semibold text-brand-600 hover:underline";

/** Consent line under the student auth buttons. Links open a new tab so typed details are kept. */
export function LegalNotice({ action }: { action: "creating an account" | "signing in" }) {
  return (
    <p className="mt-2 text-center text-xs text-slate-500">
      By {action} you agree to the{" "}
      <a href="/terms" target="_blank" rel="noopener" className={LINK}>
        Terms
      </a>{" "}
      and{" "}
      <a href="/privacy" target="_blank" rel="noopener" className={LINK}>
        Privacy Policy
      </a>
      .
    </p>
  );
}
