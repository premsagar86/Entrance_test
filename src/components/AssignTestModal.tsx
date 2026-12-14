"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Plus, Send, Users, X } from "lucide-react";
import { api, errorMessage, peekApi } from "@/lib/client-api";
import { formatYearLabel } from "@/lib/academic-years";
import { notifyLiveUpdate } from "@/lib/live-updates";
import { DURATION_PRESETS, type TestSettingsValues, validateTestSettings } from "@/lib/test-form";
import { Badge, Button, Select, fromLocalInput } from "@/components/admin";
import { Modal } from "@/components/Modal";
import { TestSettingsFields } from "@/components/TestSettingsFields";
import { useToast } from "@/components/Toast";
import { ErrorText, Segmented } from "@/components/ui";

export interface SimpleTestOption {
  id: string;
  title: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  durationMin: number;
  _count?: { questions: number; assignments: number };
}

type ModalMode = "existing" | "new";

interface AssignTestProps {
  open: boolean;
  onClose: () => void;
  studentIds: string[];
  batchLabel?: string;
  yearFilter?: number | null;
  summaryLabel: string;
  onAssigned?: () => void;
}

/**
 * Reusable Assign / Create & Publish modal for assigning selected students (or a whole batch)
 * to an existing test or spinning up a new test studio pre-assigned to them.
 */
export function AssignTestModal(props: AssignTestProps) {
  return (
    <Modal open={props.open} onClose={props.onClose} label="Assign or create test" className="max-w-2xl">
      {props.open && <AssignTestModalBody {...props} />}
    </Modal>
  );
}

function AssignTestModalBody({ onClose, studentIds, batchLabel, yearFilter, summaryLabel, onAssigned }: AssignTestProps) {
  const router = useRouter();
  const toast = useToast();
  const cached = peekApi<{ items: SimpleTestOption[] }>("/api/admin/tests")?.data.items ?? [];
  const [mode, setMode] = useState<ModalMode>("existing");
  const [tests, setTests] = useState<SimpleTestOption[]>(cached);
  const [selectedTestId, setSelectedTestId] = useState<string>(() => cached[0]?.id ?? "");
  const [loadingTests, setLoadingTests] = useState(() => cached.length === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const groupPrefix = [yearFilter ? formatYearLabel(yearFilter) : null, batchLabel].filter(Boolean).join(" · ");
  const [f, setF] = useState<TestSettingsValues>(() => ({
    title: groupPrefix ? `${groupPrefix} Assessment` : studentIds.length === 1 ? "Individual Assessment" : "Selected Students Assessment",
    durationMin: String(DURATION_PRESETS[2]),
    negativeMarking: "0",
    startAt: "",
    endAt: "",
    holdResults: false,
    showAnswers: true,
    tabSwitchGuard: true,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    api<{ items: SimpleTestOption[] }>("GET", "/api/admin/tests").then((res) => {
      if (!active) return;
      setLoadingTests(false);
      if (!res.ok) return setError(errorMessage(res));
      setTests(res.data.items);
      if (res.data.items.length > 0) {
        setSelectedTestId((prev) => prev || res.data.items[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const pickedTest = tests.find((t) => t.id === selectedTestId);

  const hasTarget = studentIds.length > 0 || Boolean(batchLabel) || Boolean(yearFilter);
  const buildAssignPayload = () => {
    if (studentIds.length > 0) return { studentIds };
    if (batchLabel && yearFilter) return { batch: batchLabel, year: yearFilter };
    if (batchLabel) return { batch: batchLabel };
    if (yearFilter) return { year: yearFilter };
    return null;
  };

  async function assignExisting(publishNow: boolean) {
    if (!selectedTestId) return setError("Please choose a test.");
    const assignPayload = buildAssignPayload();
    if (!assignPayload) return setError("No students selected.");

    setBusy(true);
    setError("");
    const res = await api<{ assigned: number; matched: number }>(
      "POST",
      `/api/admin/tests/${selectedTestId}/assign`,
      assignPayload,
    );
    if (!res.ok) {
      setBusy(false);
      return setError(errorMessage(res));
    }

    if (publishNow && pickedTest?.status === "DRAFT") {
      const pub = await api<{ questionOrders?: number[] }>("POST", `/api/admin/tests/${selectedTestId}/publish`);
      setBusy(false);
      if (!pub.ok) {
        notifyLiveUpdate("tests", selectedTestId);
        toast(`Assigned ${res.data.matched} student(s), but publish needs questions/keys first.`, "error");
        onAssigned?.();
        onClose();
        router.push(`/admin/tests/${selectedTestId}`);
        return;
      }
      notifyLiveUpdate("tests", selectedTestId);
      notifyLiveUpdate("results", selectedTestId);
      toast(`Assigned ${res.data.matched} student(s) & published "${pickedTest.title}".`);
      onAssigned?.();
      onClose();
      return;
    }

    setBusy(false);
    notifyLiveUpdate("tests", selectedTestId);
    toast(`Assigned ${res.data.matched} student(s) to "${pickedTest?.title ?? "test"}".`);
    onAssigned?.();
    onClose();
  }

  async function createAndOpenStudio(e: React.FormEvent) {
    e.preventDefault();
    const v = validateTestSettings(f);
    setErrors(v);
    if (Object.keys(v).length) return;
    const assignPayload = buildAssignPayload();
    if (!assignPayload || !hasTarget) return setError("No students selected.");

    setBusy(true);
    setError("");
    const created = await api<{ id: string }>("POST", "/api/admin/tests", {
      title: f.title.trim(),
      durationMin: Number(f.durationMin),
      negativeMarking: Number(f.negativeMarking),
      startAt: fromLocalInput(f.startAt),
      endAt: fromLocalInput(f.endAt),
      holdResults: f.holdResults,
      showAnswers: f.showAnswers,
      tabSwitchGuard: f.tabSwitchGuard,
    });
    if (!created.ok) {
      setBusy(false);
      return setError(errorMessage(created));
    }

    await api("POST", `/api/admin/tests/${created.data.id}/assign`, assignPayload);
    setBusy(false);
    notifyLiveUpdate("tests", created.data.id);
    toast("Test created & students assigned. Add questions and publish immediately.");
    onClose();
    router.push(`/admin/tests/${created.data.id}`);
  }

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <BookOpen className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Assign &amp; publish test</h2>
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Users className="h-3.5 w-3.5 text-brand-600" /> {summaryLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-5 max-w-md">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "existing", label: "Assign existing test" },
            { value: "new", label: "Create & publish new" },
          ]}
        />
      </div>

      {mode === "existing" ? (
        <div className="space-y-4">
          <Select
            label="Select test"
            value={selectedTestId}
            disabled={loadingTests || tests.length === 0}
            onChange={(e) => setSelectedTestId(e.target.value)}
          >
            {tests.length === 0 ? (
              <option value="">{loadingTests ? "Loading tests..." : "No tests yet — switch to Create new"}</option>
            ) : (
              tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} ({t.status.toLowerCase()} · {t._count?.questions ?? 0} Qs · {t.durationMin}m)
                </option>
              ))
            )}
          </Select>

          {pickedTest && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{pickedTest.title}</span>
                <Badge tone={pickedTest.status === "PUBLISHED" ? "green" : pickedTest.status === "DRAFT" ? "gray" : "amber"}>
                  {pickedTest.status.toLowerCase()}
                </Badge>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {pickedTest._count?.questions ?? 0} questions · {pickedTest._count?.assignments ?? 0} assigned
              </span>
            </div>
          )}

          <ErrorText message={error} />

          <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:flex-wrap sm:items-center">
            {pickedTest?.status === "DRAFT" ? (
              <>
                <Button variant="primary" className="w-full sm:w-auto" busy={busy} onClick={() => void assignExisting(true)}>
                  <Send className="h-4 w-4" /> Assign &amp; Publish now
                </Button>
                <Button className="w-full sm:w-auto" busy={busy} onClick={() => void assignExisting(false)}>
                  Assign to draft only
                </Button>
              </>
            ) : (
              <Button variant="primary" className="w-full sm:w-auto" busy={busy} disabled={!pickedTest} onClick={() => void assignExisting(false)}>
                <Send className="h-4 w-4" /> Assign students immediately
              </Button>
            )}
            <Button type="button" variant="ghost" className="w-full sm:ml-auto sm:w-auto" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={createAndOpenStudio} className="space-y-4" noValidate>
          <TestSettingsFields values={f} onChange={setF} errors={errors} />
          <ErrorText message={error} />
          <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
            <Button type="submit" variant="primary" className="w-full sm:w-auto" busy={busy}>
              <Plus className="h-4 w-4" /> Create, assign &amp; open publish studio
            </Button>
            <Button type="button" className="w-full sm:w-auto" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </>
  );
}
