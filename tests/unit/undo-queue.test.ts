import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clampUndoDelay, DEFAULT_UNDO_DELAY_MS, scheduleUndoableAction } from "@/lib/undo-queue";

describe("undo-queue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("clamps delay to the 5-10 second Undo window", () => {
    expect(clampUndoDelay()).toBe(DEFAULT_UNDO_DELAY_MS);
    expect(clampUndoDelay(1000)).toBe(5000);
    expect(clampUndoDelay(25_000)).toBe(10_000);
    expect(clampUndoDelay(7500)).toBe(7500);
  });

  it("delays execution until the timer expires and commits once", async () => {
    const onCommit = vi.fn().mockResolvedValue(undefined);
    const onUndo = vi.fn();
    const onSettled = vi.fn();

    const job = scheduleUndoableAction(1, { delayMs: 7000, onCommit, onUndo, onSettled });
    expect(job.isPending()).toBe(true);

    await vi.advanceTimersByTimeAsync(6999);
    expect(onCommit).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
    expect(onSettled).toHaveBeenCalledWith(true);
    expect(job.isPending()).toBe(false);
  });

  it("cancels pending commit and invokes onUndo when Undo is triggered", async () => {
    const onCommit = vi.fn();
    const onUndo = vi.fn();
    const onSettled = vi.fn();

    const job = scheduleUndoableAction(2, { delayMs: 6000, onCommit, onUndo, onSettled });
    expect(job.cancel()).toBe(true);
    expect(job.cancel()).toBe(false);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith(false);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("rolls back optimistic change if delayed commit returns ok: false", async () => {
    const onCommit = vi.fn().mockResolvedValue({ ok: false, error: "Cannot delete" });
    const onUndo = vi.fn();
    const onError = vi.fn();
    const onSettled = vi.fn();

    scheduleUndoableAction(3, { delayMs: 5000, onCommit, onUndo, onError, onSettled });
    await vi.advanceTimersByTimeAsync(5000);

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("Cannot delete");
    expect(onSettled).toHaveBeenCalledWith(false);
  });

  it("flushes immediately without double-committing when timer would fire", async () => {
    const onCommit = vi.fn().mockResolvedValue(undefined);
    const job = scheduleUndoableAction(4, { delayMs: 8000, onCommit, onUndo: () => {} });

    await job.flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
