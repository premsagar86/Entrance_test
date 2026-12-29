"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { api, postJson } from "@/lib/client-api";
import { ACADEMIC_YEARS } from "@/lib/academic-years";
import { SPRING_UI } from "@/components/motion";
// Turnstile verification temporarily disabled for slow/restricted networks (kept commented, not removed):
// import { resolveTurnstileSiteKey, Turnstile } from "@/components/Turnstile";
import { ErrorText, SubmitButton } from "@/components/ui";
import { FloatField, SelectField } from "@/components/auth/FloatField";
import { LegalNotice } from "@/components/auth/LegalNotice";

const stg = (i: number) => ({ "--i": i }) as CSSProperties;

export function StudentLoginForm() {
  // const siteKey = resolveTurnstileSiteKey(turnstileSiteKey);
  const router = useRouter();
  const [rollNo, setRollNo] = useState("");
  const [year, setYear] = useState("");
  const [section, setSection] = useState("");
  const [sections, setSections] = useState<string[]>([]);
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

  useEffect(() => {
    api<{ items: string[] }>("GET", "/api/auth/sections").then((res) => {
      if (res.ok) setSections(res.data.items);
      else setError("Could not load the sections. Please refresh the page.");
    });
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    // if (siteKey && !token) return fail("Please complete the verification.");
    setBusy(true);
    const res = await postJson("/api/auth/student/login", {
      rollNo: rollNo.trim().toUpperCase(),
      year: Number(year),
      section,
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
      <div className="stg grid grid-cols-2 gap-4" style={stg(0)}>
        <SelectField label="Year" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="" disabled>
            Select
          </option>
          {ACADEMIC_YEARS.map((y) => (
            <option key={y.value} value={y.value}>
              {y.label}
            </option>
          ))}
        </SelectField>
        <SelectField label="Section" value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="" disabled>
            Select
          </option>
          {sections.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="stg" style={stg(1)}>
        <FloatField
          label="Roll number"
          secret
          autoComplete="current-password"
          maxLength={40}
          required
          value={rollNo}
          onChange={(e) => setRollNo(e.target.value)}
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
        Can&apos;t sign in? Contact your institute to check your registered details.
      </p>
    </form>
  );
}
