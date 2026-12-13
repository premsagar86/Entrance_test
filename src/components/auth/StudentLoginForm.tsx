"use client";

import { useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Hash, Mail } from "lucide-react";
import { motion } from "motion/react";
import { postJson } from "@/lib/client-api";
import { SPRING_UI } from "@/components/motion";
// Turnstile verification temporarily disabled for slow/restricted networks (kept commented, not removed):
// import { resolveTurnstileSiteKey, Turnstile } from "@/components/Turnstile";
import { ErrorText, Segmented, SubmitButton } from "@/components/ui";
import { FloatField } from "@/components/auth/FloatField";

const stg = (i: number) => ({ "--i": i }) as CSSProperties;

type VerifyMode = "rollNo" | "dob";

export function StudentLoginForm({ onSwitchToSignUp }: { active: boolean; turnstileSiteKey?: string; onSwitchToSignUp?: () => void }) {
  // const siteKey = resolveTurnstileSiteKey(_turnstileSiteKey);
  const router = useRouter();
  const [mode, setMode] = useState<VerifyMode>("rollNo");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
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
      email: email.trim(),
      ...(mode === "dob" ? { dob: secret } : { rollNo: secret.trim() }),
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
        <FloatField label="Email" icon={Mail} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="stg space-y-2" style={stg(1)}>
        <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sign in with</span>
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setSecret("");
          }}
          options={[
            { value: "rollNo", label: "Roll number" },
            { value: "dob", label: "Date of birth" },
          ]}
        />
      </div>
      <div className="stg" style={stg(2)}>
        {mode === "dob" ? (
          <FloatField key="dob" label="Date of birth" alwaysFloat type="date" required value={secret} onChange={(e) => setSecret(e.target.value)} />
        ) : (
          <FloatField
            key="roll"
            label="Roll number"
            icon={Hash}
            type="text"
            autoComplete="off"
            maxLength={40}
            required
            hint="Enter your roll number as your password."
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
          />
        )}
      </div>
      {/* {_active && <Turnstile siteKey={siteKey} onToken={onToken} resetKey={resetKey} />} */}
      {error && (
        <motion.div key={errKey} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_UI}>
          <ErrorText message={error} />
        </motion.div>
      )}
      <div className="stg pt-1" style={stg(3)}>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </div>
      <p className="stg text-center text-xs text-slate-500" style={stg(4)}>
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
