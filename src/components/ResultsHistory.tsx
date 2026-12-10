"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import { api, errorMessage, peekApi, prefetchApi } from "@/lib/client-api";
import { useStudentLiveUpdates } from "@/lib/live-updates";
import { Badge, Empty, Panel, SkeletonRows, formatDate } from "@/components/admin";
import { SPRING_SOFT } from "@/components/motion";
import { ErrorText } from "@/components/ui";
import { percent } from "@/lib/student-summary";

interface Row {
  id: string;
  title: string;
  status: "SUBMITTED" | "EXPIRED" | "IN_PROGRESS";
  submittedAt: string | null;
  released: boolean;
  showAnswers?: boolean;
  score: number | null;
  totalMarks: number | null;
}

const bar = (p: number) => (p >= 70 ? "bg-emerald-500" : p >= 40 ? "bg-amber-500" : "bg-red-500");

export function ResultsHistory() {
  const [rows, setRows] = useState<Row[] | null>(() => peekApi<{ items: Row[] }>("/api/student/results")?.data.items ?? null);
  const [error, setError] = useState("");

  const refresh = useCallback(() => {
    api<{ items: Row[] }>("GET", "/api/student/results").then((res) => {
      if (!res.ok) return setError(errorMessage(res));
      setError("");
      setRows(res.data.items);
    });
  }, []);

  useEffect(() => {
    let active = true;
    api<{ items: Row[] }>("GET", "/api/student/results").then((res) => {
      if (!active) return;
      if (!res.ok) return setError(errorMessage(res));
      setError("");
      setRows(res.data.items);
    });
    return () => {
      active = false;
    };
  }, []);

  useStudentLiveUpdates(["results", "tests"], refresh);

  if (error) return <ErrorText message={error} />;
  if (!rows) return <Panel><SkeletonRows rows={4} /></Panel>;
  if (rows.length === 0) return <Empty title="No results yet" text="Once you finish a test, your score will be listed here." />;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <ul className="divide-y divide-slate-100">
        {rows.map((r, idx) => {
          const p = r.released ? percent(r.score, r.totalMarks ?? 0) : null;
          return (
            <motion.li key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING_SOFT, delay: Math.min(idx, 10) * 0.03 }}>
              <Link
                href={`/result/${r.id}`}
                onMouseEnter={() => prefetchApi(`/api/student/attempts/${r.id}/result`)}
                onFocus={() => prefetchApi(`/api/student/attempts/${r.id}/result`)}
                className="group flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 transition hover:bg-brand-50/50"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-medium text-slate-900">{r.title}</p>
                  <p className="mt-0.5 text-sm text-slate-500">Submitted {formatDate(r.submittedAt)}</p>
                </div>
                {r.status === "EXPIRED" && <Badge tone="amber">Time ran out</Badge>}
                {r.released && r.showAnswers && <Badge tone="blue">Answers available</Badge>}
                {r.released && r.score !== null && p !== null ? (
                  <div className="w-44 shrink-0">
                    <div className="flex justify-between font-mono text-sm">
                      <span className="font-semibold text-slate-900">{r.score}/{r.totalMarks}</span>
                      <span className="text-slate-500">{p}%</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                      <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={SPRING_SOFT} className={`h-full origin-left rounded-full ${bar(p)}`} style={{ width: `${p}%` }} />
                    </div>
                  </div>
                ) : (
                  <Badge>Result pending</Badge>
                )}
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-1 group-hover:text-brand-600" />
              </Link>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
