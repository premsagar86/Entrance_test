"use client";

import { useEffect, useState } from "react";
import { Users, X } from "lucide-react";
import { api } from "@/lib/client-api";
import { Select } from "@/components/admin";
import { Segmented } from "@/components/ui";
import { SpringIn } from "@/components/motion";

export type AudienceMode = "none" | "all" | "batch";

export interface AudienceSelection {
  mode: AudienceMode;
  batches: string[];
}

/** Reusable batch / all-students selector used when creating or publishing tests. */
export function BatchAudiencePicker({
  value,
  onChange,
  noneLabel,
  hint,
}: {
  value: AudienceSelection;
  onChange: (next: AudienceSelection) => void;
  noneLabel?: string;
  hint?: string;
}) {
  const [batches, setBatches] = useState<{ name: string; count: number }[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let active = true;
    api<{ items: { name: string; count: number }[]; total: number }>("GET", "/api/admin/batches").then((res) => {
      if (!active || !res.ok) return;
      setBatches(res.data.items);
      setTotal(res.data.total);
    });
    return () => {
      active = false;
    };
  }, []);

  const remaining = batches.filter((b) => !value.batches.includes(b.name));
  const pickedCount = batches.filter((b) => value.batches.includes(b.name)).reduce((s, b) => s + b.count, 0);

  const options: { value: AudienceMode; label: string }[] = [
    ...(noneLabel ? [{ value: "none" as const, label: noneLabel }] : []),
    { value: "all", label: "All students" },
    { value: "batch", label: "Selected batches" },
  ];

  return (
    <div className="space-y-3">
      <div className={noneLabel ? "max-w-lg" : "max-w-sm"}>
        <Segmented value={value.mode} onChange={(mode) => onChange({ ...value, mode })} options={options} />
      </div>

      {value.mode === "none" && hint && <p className="text-sm text-slate-500">{hint}</p>}

      {value.mode === "all" && (
        <SpringIn y={6} className="flex items-center gap-2 text-sm text-slate-600">
          <Users className="h-4 w-4 text-brand-600" />
          <span>
            Will assign to <strong>every registered student</strong>
            {total ? ` (${total})` : ""}.
          </span>
        </SpringIn>
      )}

      {value.mode === "batch" && (
        <SpringIn y={6} className="space-y-3">
          <div className="max-w-sm">
            <Select
              aria-label="Add a batch"
              value=""
              disabled={remaining.length === 0}
              onChange={(e) => {
                if (e.target.value) onChange({ mode: "batch", batches: [...value.batches, e.target.value] });
              }}
            >
              <option value="">
                {batches.length === 0
                  ? "No batches yet"
                  : remaining.length === 0
                    ? "All batches selected"
                    : "Select a batch to add..."}
              </option>
              {remaining.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name} ({b.count} student{b.count === 1 ? "" : "s"})
                </option>
              ))}
            </Select>
          </div>
          {value.batches.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {value.batches.map((name) => (
                <span
                  key={name}
                  className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-sm font-medium text-brand-700"
                >
                  {name}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    onClick={() => onChange({ mode: "batch", batches: value.batches.filter((x) => x !== name) })}
                    className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-brand-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              <span className="font-mono text-xs text-slate-500">{pickedCount} students</span>
            </div>
          )}
        </SpringIn>
      )}
    </div>
  );
}
