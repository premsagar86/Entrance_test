"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Hash, Mail, User } from "lucide-react";
import { motion } from "motion/react";
import { api, postJson } from "@/lib/client-api";
import { SPRING_UI } from "@/components/motion";
import { ErrorText, SubmitButton } from "@/components/ui";
import { FloatField } from "@/components/auth/FloatField";

const stg = (i: number) => ({ "--i": i }) as CSSProperties;
const DEFAULT_BATCHES = [
  "CSE-A",
  "CSE-B1",
  "CSE-B2",
  "CSE-B3",
  "CSE-C1",
  "CSE-C2",
  "CSE-C3",
  "CSE-D1",
  "CSE-D2",
  "CSE-E1",
  "CSE-E2",
  "CSE-F1",
  "CSE-F2",
];

export function StudentSignupForm({ onSwitchToSignIn }: { onSwitchToSignIn: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [batches, setBatches] = useState<string[]>(DEFAULT_BATCHES);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [error, setError] = useState("");
  const [errKey, setErrKey] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api<{ items: string[] }>("GET", "/api/auth/batches").then((res) => {
      if (!active) return;
      if (res.ok && res.data.items.length > 0) setBatches(res.data.items);
    });
    return () => {
      active = false;
    };
  }, []);

  const fail = (msg: string) => {
    setError(msg);
    setErrKey((k) => k + 1);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!name.trim()) return fail("Please enter your full name.");
    if (!rollNo.trim()) return fail("Please enter your roll number.");
    if (!selectedBatch.trim()) return fail("Please select your batch.");

    setBusy(true);
    const res = await postJson("/api/auth/student/signup", {
      name: name.trim(),
      email: email.trim(),
      rollNo: rollNo.trim(),
      batch: selectedBatch.trim(),
    });
    setBusy(false);

    if (res.ok) {
      router.replace("/dashboard");
      return;
    }

    fail(
      res.status === 429
        ? "Too many signup attempts. Please wait a moment and try again."
        : res.status === 503
          ? "Server is handling high traffic. Please retry in a few seconds."
          : res.data.error ?? "Signup failed.",
    );
  }

  return (
    <form onSubmit={onSubmit} className="min-w-0 space-y-3.5">
      <div className="stg" style={stg(0)}>
        <FloatField
          label="Full name"
          icon={User}
          type="text"
          autoComplete="name"
          maxLength={120}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="stg" style={stg(1)}>
        <FloatField
          label="Email"
          icon={Mail}
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="stg" style={stg(2)}>
        <FloatField
          label="Roll number"
          icon={Hash}
          type="text"
          autoComplete="off"
          maxLength={40}
          required
          hint="Your roll number acts as your password to sign in."
          value={rollNo}
          onChange={(e) => setRollNo(e.target.value)}
        />
      </div>

      <div className="stg" style={stg(3)}>
        <label className="relative block pt-4">
          <span className="pointer-events-none absolute left-0 top-0 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Batch
          </span>
          <select
            required
            value={selectedBatch}
            onChange={(e) => setSelectedBatch(e.target.value)}
            aria-label="Batch"
            className="h-10 w-full appearance-none border-b border-slate-300 bg-transparent pr-8 text-[15px] text-slate-900 outline-none transition-colors focus:border-brand-600"
          >
            <option value="" disabled>
              Select your batch...
            </option>
            {batches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute bottom-3 right-0 h-4 w-4 text-slate-400" />
        </label>
      </div>

      {error && (
        <motion.div key={errKey} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_UI}>
          <ErrorText message={error} />
        </motion.div>
      )}

      <div className="stg pt-1" style={stg(4)}>
        <SubmitButton busy={busy}>Create student account</SubmitButton>
      </div>

      <p className="stg text-center text-xs text-slate-500" style={stg(5)}>
        Already registered?{" "}
        <button type="button" onClick={onSwitchToSignIn} className="font-semibold text-brand-600 hover:underline">
          Sign in instead
        </button>
      </p>
    </form>
  );
}
