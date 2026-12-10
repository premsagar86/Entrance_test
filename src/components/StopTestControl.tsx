"use client";

import { useState } from "react";
import { Square } from "lucide-react";
import { api, errorMessage } from "@/lib/client-api";
import { notifyLiveUpdate } from "@/lib/live-updates";
import { Button } from "@/components/admin";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";

/** Renders a Stop test button with a confirmation modal for published tests. */
export function StopTestControl({
  testId,
  testTitle,
  inProgressCount,
  small = false,
  onStopped,
}: {
  testId: string;
  testTitle: string;
  inProgressCount?: number;
  small?: boolean;
  onStopped: () => void;
}) {
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [stopping, setStopping] = useState(false);

  async function stopTest() {
    setStopping(true);
    const res = await api<{ ok: true; stoppedAttempts?: number }>("POST", `/api/admin/tests/${testId}/stop`);
    setStopping(false);
    setConfirmOpen(false);
    if (res.ok) {
      notifyLiveUpdate("tests", testId);
      notifyLiveUpdate("results", testId);
      const count = res.data.stoppedAttempts ?? 0;
      toast(count > 0 ? `Test stopped. ${count} active attempt${count === 1 ? "" : "s"} submitted.` : "Test stopped and closed.");
      onStopped();
    } else {
      toast(errorMessage(res), "error");
    }
  }

  return (
    <>
      <Button
        small={small}
        variant="ghost"
        className="border border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700"
        onClick={() => setConfirmOpen(true)}
      >
        <Square className={small ? "h-3.5 w-3.5" : "h-4 w-4"} /> Stop test
      </Button>
      <Modal open={confirmOpen} onClose={() => !stopping && setConfirmOpen(false)} dismissible={!stopping} label="Stop test">
        <h2 className="text-lg font-semibold text-slate-900">Stop &quot;{testTitle}&quot; now?</h2>
        <p className="mt-2 text-sm text-slate-600">
          This closes the test immediately so no new students can start.{" "}
          {typeof inProgressCount === "number"
            ? inProgressCount > 0
              ? `${inProgressCount} student${inProgressCount === 1 ? "" : "s"} currently taking the test will have their saved answers submitted automatically.`
              : "No students are currently in progress."
            : "Any students currently taking the test will have their saved answers submitted immediately."}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" disabled={stopping} onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="ghost"
            busy={stopping}
            onClick={() => void stopTest()}
            className="bg-red-600 text-white hover:bg-red-700 hover:text-white"
          >
            <Square className="h-4 w-4" /> Stop test
          </Button>
        </div>
      </Modal>
    </>
  );
}
