"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Hash } from "lucide-react";
import { motion } from "motion/react";
import { postJson } from "@/lib/client-api";
import { SPRING_UI } from "@/components/motion";
// Turnstile verification temporarily disabled for slow/restricted networks (kept commented, not removed):
// import { resolveTurnstileSiteKey, Turnstile } from "@/components/Turnstile";
import { ErrorText, SubmitButton } from "@/components/ui";
import { FloatField } from "@/components/auth/FloatField";
import { LegalNotice } from "@/components/auth/LegalNotice";

const stg = (i: number) => ({ "--i": i }) as CSSProperties;

export function StudentLoginForm({ onSwitchToSignUp }: { active: boolean; turnstileSiteKey?: string; onSwitchToSignUp?: () => void }) {
  // const siteKey = resolveTurnstileSiteKey(_turnstileSiteKey);
  const router = useRouter();
  const [rollNo, setRollNo] = useState("");
  const [dob, setDob] = useState("");
  // const [token, setToken] = useState("");
  // const [resetKey, setResetKey] = useState(0);
  const [error, setError] = useState("");
  const [errKey, setErrKey] = useState(0);
  const [busy, setBusy] = useState(false);
  // const onToken = useCallback((t: string) => setToken(t), []);

  const fail = (msg: string) => {
    setError(msg);
    setErrKey((k) => k + 1);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    // if (siteKey && !token) return fail("Please complete the verification.");
    setBusy(true);
    const res = await postJson("/api/auth/student/login", {
      rollNo: rollNo.trim(),
      dob,
      // ...(token ? { turnstile: token } : {}),
    });
    setBusy(false);
    if (res.ok) {
      router.replace("/dashboard");
      return;
    }
    fail(
      res.status === 429
        ? "Too many attempts. Please wait a few minutes and try again."
        : res.status === 503
          ? "Server is busy. Please retry in a few seconds."
          : res.data.error ?? "Login failed.",
    );
    // setResetKey((k) => k + 1);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="stg" style={stg(0)}>
        <FloatField
          label="Roll number (User ID)"
          icon={Hash}
          type="text"
          autoComplete="username"
          maxLength={40}
          required
          value={rollNo}
          onChange={(e) => setRollNo(e.target.value)}
        />
      </div>
      <div className="stg" style={stg(1)}>
        <FloatField
          label="Date of birth (Password)"
          alwaysFloat
          type="date"
          autoComplete="off"
          required
          value={dob}
          onChange={(e) => setDob(e.target.value)}
        />
      </div>
      {/* {_active && <Turnstile siteKey={siteKey} onToken={onToken} resetKey={resetKey} />} */}
      {error && (
        <motion.div key={errKey} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_UI}>
          <ErrorText message={error} />
        </motion.div>
      )}
      <div className="stg pt-1" style={stg(2)}>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
        <LegalNotice action="signing in" />
      </div>
      <p className="stg text-center text-xs text-slate-500" style={stg(3)}>
        {onSwitchToSignUp ? (
          <>
            New student?{" "}
            <button type="button" onClick={onSwitchToSignUp} className="font-semibold text-brand-600 hover:underline">
              Create an account
            </button>
          </>
        ) : (
          "Can't sign in? Contact your institute to check your registered details."
        )}
      </p>
    </form>
  );
}
