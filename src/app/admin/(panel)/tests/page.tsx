"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, BarChart3, BookOpen, CalendarClock, Clock, FileUp, ListChecks, Plus, Search, ShieldCheck, ShieldOff, Trash2, Users, X } from "lucide-react";
import { api, errorMessage, peekApi, prefetchApi } from "@/lib/client-api";
import { validateTestSettings, type TestSettingsValues } from "@/lib/test-form";
import { Badge, Button, Empty, LinkButton, PageHeader, Panel, SkeletonRows, formatDate, fromLocalInput } from "@/components/admin";
import { BatchAudiencePicker, type AudienceSelection } from "@/components/BatchAudiencePicker";
import { TestSettingsFields } from "@/components/TestSettingsFields";
import { Expand, SpringIn } from "@/components/motion";
import { usePendingActions, useToast } from "@/components/Toast";
import { ErrorText } from "@/components/ui";

interface TestRow {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMin: number;
  totalMarks: number;
  tabSwitchGuard?: boolean;
  startAt: string | null;
  endAt: string | null;
  createdAt: string;
  _count: { questions: number; assignments: number; attempts: number };
}

type StatusFilter = "ALL" | "PUBLISHED" | "DRAFT" | "CLOSED";

const TONE = { DRAFT: "gray", PUBLISHED: "green", CLOSED: "amber" } as const;
const TILE = { DRAFT: "from-slate-500 to-slate-400", PUBLISHED: "from-emerald-600 to-teal-400", CLOSED: "from-amber-500 to-orange-400" } as const;

export default function TestsPage() {
  const toast = useToast();
  const pending = usePendingActions();
  const [tests, setTests] = useState<TestRow[]>(() => peekApi<{ items: TestRow[] }>("/api/admin/tests")?.data.items ?? []);
  const [loading, setLoading] = useState(() => !peekApi("/api/admin/tests"));
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [q, setQ] = useState("");

  useEffect(() => {
    let active = true;
    api<{ items: TestRow[] }>("GET", "/api/admin/tests").then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) return setError(errorMessage(res));
      setTests(res.data.items);
    });
    return () => {
      active = false;
    };
  }, []);

  function remove(test: TestRow) {
    const idx = tests.findIndex((t) => t.id === test.id);
    setTests((prev) => prev.filter((t) => t.id !== test.id));
    toast.undo({
      text: `Deleted "${test.title}".`,
      pendingKey: `test:${test.id}`,
      onUndo: () => {
        setTests((prev) => {
          if (prev.some((t) => t.id === test.id)) return prev;
          const next = prev.slice();
          next.splice(idx < 0 ? next.length : Math.min(idx, next.length), 0, test);
          return next;
        });
      },
      onCommit: async () => {
        const res = await api("DELETE", `/api/admin/tests/${test.id}`);
        if (!res.ok) return { ok: false, error: errorMessage(res) };
      },
      beacon: { url: `/api/admin/tests/${test.id}`, method: "DELETE" },
    });
  }

  const visibleTests = useMemo(() => tests.filter((t) => !pending.has(`test:${t.id}`)), [tests, pending]);
  const counts = useMemo(
    () => ({
      ALL: visibleTests.length,
      PUBLISHED: visibleTests.filter((t) => t.status === "PUBLISHED").length,
      DRAFT: visibleTests.filter((t) => t.status === "DRAFT").length,
      CLOSED: visibleTests.filter((t) => t.status === "CLOSED").length,
    }),
    [visibleTests],
  );
  const filteredTests = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return visibleTests.filter(
      (t) => (statusFilter === "ALL" || t.status === statusFilter) && (!needle || t.title.toLowerCase().includes(needle)),
    );
  }, [visibleTests, statusFilter, q]);

  return (
    <>
      <PageHeader
        title="Tests"
        icon={BookOpen}
        subtitle="Create tests with rules and audience upfront, or upload a question document."
        action={
          <>
            <LinkButton href="/admin/documents">
              <FileUp className="h-4 w-4" /> Upload document
            </LinkButton>
            <Button variant="primary" onClick={() => setCreating((c) => !c)}>
              <Plus className={`h-4 w-4 transition-transform duration-300 ${creating ? "rotate-45" : ""}`} /> {creating ? "Close studio" : "New test"}
            </Button>
          </>
        }
      />

      <Expand open={creating}>
        <div className="pb-6">
          <CreateTest onCancel={() => setCreating(false)} />
        </div>
      </Expand>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter tests by status">
          {(
            [
              { key: "ALL", label: "All" },
              { key: "PUBLISHED", label: "Published" },
              { key: "DRAFT", label: "Drafts" },
              { key: "CLOSED", label: "Closed" },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                }`}
              >
                {tab.label} ({counts[tab.key]})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input-base bg-white pl-9 pr-8"
            placeholder="Search tests..."
            aria-label="Search tests"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <ErrorText message={error} />
      {loading ? (
        <Panel>
          <SkeletonRows rows={4} />
        </Panel>
      ) : filteredTests.length === 0 ? (
        <Empty
          icon={BookOpen}
          title={visibleTests.length === 0 ? "No tests yet" : "No matching tests"}
          text={visibleTests.length === 0 ? "Create one here or upload a document." : "Try clearing your search or switching status filter."}
          action={
            visibleTests.length === 0 ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" /> New test
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredTests.map((t, i) => (
            <SpringIn
              key={t.id}
              delay={Math.min(i, 10) * 0.03}
              className="card-hover group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <Link
                href={`/admin/tests/${t.id}`}
                onMouseEnter={() => {
                  prefetchApi(`/api/admin/tests/${t.id}`);
                  prefetchApi(`/api/admin/tests/${t.id}/questions`);
                }}
                onFocus={() => {
                  prefetchApi(`/api/admin/tests/${t.id}`);
                  prefetchApi(`/api/admin/tests/${t.id}/questions`);
                }}
                className="flex min-w-0 flex-1 basis-full items-start gap-3 sm:basis-56 sm:items-center sm:gap-4"
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-sm sm:h-12 sm:w-12 ${TILE[t.status]}`}>
                  <BookOpen className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words font-semibold text-slate-900 group-hover:text-brand-600 sm:truncate">{t.title}</h3>
                    <Badge tone={TONE[t.status]} live={t.status === "PUBLISHED"}>
                      {t.status.toLowerCase()}
                    </Badge>
                    {t.tabSwitchGuard === false ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        <ShieldOff className="h-3 w-3" /> Guard off
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
                        <ShieldCheck className="h-3 w-3" /> Guard on
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500">
                    <span className="flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" /> {t._count.questions} questions</span>
                    <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {t.durationMin} min</span>
                    <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {t._count.assignments} assigned</span>
                    <span className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" /> {t.startAt ? `${formatDate(t.startAt)} - ${formatDate(t.endAt)}` : "Anytime"}</span>
                  </div>
                </div>
                <ArrowRight className="mt-1 h-5 w-5 shrink-0 text-slate-300 transition group-hover:translate-x-1 group-hover:text-brand-600 sm:mt-0" />
              </Link>
              <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-2.5 sm:w-auto sm:border-t-0 sm:pt-0">
                {t.status !== "DRAFT" && (
                  <LinkButton small href={`/admin/tests/${t.id}/results`}>
                    <BarChart3 className="h-3.5 w-3.5" /> Results ({t._count.attempts})
                  </LinkButton>
                )}
                <Button small variant="ghost" onClick={() => remove(t)} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </SpringIn>
          ))}
        </div>
      )}
    </>
  );
}

function CreateTest({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState<TestSettingsValues>({
    title: "",
    durationMin: "60",
    negativeMarking: "0",
    startAt: "",
    endAt: "",
    holdResults: false,
    showAnswers: true,
    explanationUrl: "",
    tabSwitchGuard: true,
  });
  const [audience, setAudience] = useState<AudienceSelection>({ mode: "all", batches: [] });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateTestSettings(f);
    setErrors(v);
    if (Object.keys(v).length) return;
    if (audience.mode === "batch" && audience.batches.length === 0) {
      return setServerError("Select at least one batch, or switch audience to All students / Assign later.");
    }

    setBusy(true);
    setServerError("");
    const res = await api<{ id: string }>("POST", "/api/admin/tests", {
      title: f.title.trim(),
      durationMin: Number(f.durationMin),
      negativeMarking: Number(f.negativeMarking),
      startAt: fromLocalInput(f.startAt),
      endAt: fromLocalInput(f.endAt),
      holdResults: f.holdResults,
      showAnswers: f.showAnswers,
      explanationUrl: f.explanationUrl?.trim() || null,
      tabSwitchGuard: f.tabSwitchGuard,
    });
    if (!res.ok) {
      setBusy(false);
      return setServerError(errorMessage(res));
    }

    const testId = res.data.id;
    if (audience.mode === "all") {
      await api("POST", `/api/admin/tests/${testId}/assign`, { all: true });
    } else if (audience.mode === "batch" && audience.batches.length > 0) {
      await api("POST", `/api/admin/tests/${testId}/assign`, { batches: audience.batches });
    }

    setBusy(false);
    toast("Test created. Add questions and publish when ready.");
    router.push(`/admin/tests/${testId}`);
  }

  return (
    <Panel icon={Plus} title="Create test" description="Configure duration, rules, and target students upfront—then add questions and publish in one click.">
      <form onSubmit={submit} className="space-y-5" noValidate>
        <TestSettingsFields values={f} onChange={setF} errors={errors} />

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 sm:p-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Assign students (optional)</p>
          <BatchAudiencePicker
            value={audience}
            onChange={setAudience}
            noneLabel="Assign later"
            hint="You can assign students or batches later inside the test workspace."
          />
        </div>

        <ErrorText message={serverError} />
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <Button type="submit" variant="primary" className="w-full sm:w-auto" busy={busy}>
            Create &amp; open workspace
          </Button>
          <Button type="button" className="w-full sm:w-auto" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
