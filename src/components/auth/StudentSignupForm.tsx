"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { Hash, Mail, User } from "lucide-react";
import { motion } from "motion/react";
import { api, postJson } from "@/lib/client-api";
import { ACADEMIC_YEARS } from "@/lib/academic-years";
import { SPRING_UI } from "@/components/motion";
import { ErrorText, SubmitButton } from "@/components/ui";
import { FloatField, SelectField } from "@/components/auth/FloatField";
import { LegalNotice } from "@/components/auth/LegalNotice";

interface CollegeOption {
  id: string;
  college: string;
  inviteCode: string;
  adminName: string;
}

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
  const [colleges, setColleges] = useState<CollegeOption[]>([]);
  const [collegesLoaded, setCollegesLoaded] = useState(false);
  const [selectedAdminId, setSelectedAdminId] = useState("");
  const [urlCode, setUrlCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [dob, setDob] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [batches, setBatches] = useState<string[]>(DEFAULT_BATCHES);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [error, setError] = useState("");
  const [errKey, setErrKey] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("code")?.trim() ?? "";
    let active = true;
    api<{ items: CollegeOption[] }>("GET", "/api/auth/colleges").then((res) => {
      if (!active) return;
      if (code) setUrlCode(code);
      setCollegesLoaded(true);
      if (!res.ok) return;
      const list = res.data.items;
      setColleges(list);
      if (code) {
        const match = list.find((c) => c.inviteCode.toUpperCase() === code.toUpperCase());
        if (match) {
          setSelectedAdminId(match.id);
          return;
        }
      }
      if (list.length === 1) {
        setSelectedAdminId(list[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const qs = selectedAdminId ? `?adminId=${encodeURIComponent(selectedAdminId)}` : urlCode ? `?code=${encodeURIComponent(urlCode)}` : "";
    api<{ items: string[] }>("GET", `/api/auth/batches${qs}`).then((res) => {
      if (!active) return;
      if (res.ok && res.data.items.length > 0) setBatches(res.data.items);
    });
    return () => {
      active = false;
    };
  }, [selectedAdminId, urlCode]);

  const fail = (msg: string) => {
    setError(msg);
    setErrKey((k) => k + 1);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (colleges.length > 1 && !selectedAdminId) return fail("Please select your college.");
    if (!name.trim()) return fail("Please enter your full name.");
    if (!rollNo.trim()) return fail("Please enter your roll number.");
    if (!dob) return fail("Please enter your date of birth.");
    if (!selectedYear) return fail("Please select your year.");
    if (!selectedBatch.trim()) return fail("Please select your batch.");

    setBusy(true);
    const res = await postJson("/api/auth/student/signup", {
      name: name.trim(),
      email: email.trim(),
      rollNo: rollNo.trim(),
      dob,
      year: Number(selectedYear),
      batch: selectedBatch.trim(),
      ...(selectedAdminId ? { adminId: selectedAdminId } : urlCode ? { inviteCode: urlCode } : {}),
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
    <form onSubmit={onSubmit} className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2">
      {(colleges.length > 1 || (collegesLoaded && colleges.length === 1)) && (
        <div className="stg col-span-2" style={stg(0)}>
          <SelectField
            label="College / Institute"
            value={selectedAdminId}
            onChange={(e) => {
              setSelectedAdminId(e.target.value);
              setSelectedBatch("");
            }}
          >
            <option value="" disabled>
              Select your college...
            </option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.college}
              </option>
            ))}
          </SelectField>
        </div>
      )}

      <div className="stg col-span-2" style={stg(1)}>
        <FloatField label="Full name" icon={User} type="text" autoComplete="name" maxLength={120} required value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="stg col-span-2" style={stg(2)}>
        <FloatField label="Email" icon={Mail} type="email" autoComplete="email" maxLength={254} required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>

      <div className="stg col-span-2 min-[360px]:col-span-1" style={stg(3)}>
        <FloatField label="Roll number" icon={Hash} type="text" autoComplete="username" maxLength={40} required value={rollNo} onChange={(e) => setRollNo(e.target.value)} />
      </div>

      <div className="stg col-span-2 min-[360px]:col-span-1" style={stg(3)}>
        <FloatField label="Date of birth" alwaysFloat type="date" autoComplete="bday" required value={dob} onChange={(e) => setDob(e.target.value)} />
      </div>

      <div className="stg col-span-2 min-[360px]:col-span-1" style={stg(4)}>
        <SelectField label="Year" value={selectedYear} onChange={(e) => setSelectedYear(e.target.value)}>
          <option value="" disabled>
            Select year...
          </option>
          {ACADEMIC_YEARS.map((y) => (
            <option key={y.value} value={y.value}>
              {y.label}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="stg col-span-2 min-[360px]:col-span-1" style={stg(4)}>
        <SelectField label="Batch / Section" value={selectedBatch} onChange={(e) => setSelectedBatch(e.target.value)}>
          <option value="" disabled>
            Select section...
          </option>
          {batches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </SelectField>
      </div>

      {error && (
        <motion.div key={errKey} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={SPRING_UI} className="col-span-2">
          <ErrorText message={error} />
        </motion.div>
      )}

      <div className="stg col-span-2 pt-2" style={stg(5)}>
        <SubmitButton busy={busy}>Create student account</SubmitButton>
        <LegalNotice action="creating an account" />
      </div>

      <p className="stg col-span-2 text-center text-xs text-slate-500" style={stg(6)}>
        Already registered?{" "}
        <button type="button" onClick={onSwitchToSignIn} className="font-semibold text-brand-600 hover:underline">
          Sign in instead
        </button>
      </p>
    </form>
  );
}
