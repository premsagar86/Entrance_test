import { describe, expect, it } from "vitest";
import { clearPendingAnswers, mergeRecoveredAnswers, readPendingAnswers, writePendingAnswers } from "../../src/lib/pending-answers";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe("pending answers localStorage helper", () => {
  it("writes, reads, and clears pending answers", () => {
    const store = memoryStorage();
    const pending = new Map<string, number | null>([
      ["q1", 2],
      ["q2", null],
    ]);
    writePendingAnswers("att_1", pending, store);
    expect(readPendingAnswers("att_1", store)).toEqual({ q1: 2, q2: null });

    writePendingAnswers("att_1", new Map(), store);
    expect(readPendingAnswers("att_1", store)).toEqual({});

    writePendingAnswers("att_1", new Map([["q3", 1]]), store);
    clearPendingAnswers("att_1", store);
    expect(readPendingAnswers("att_1", store)).toEqual({});
  });

  it("ignores corrupt JSON and out-of-range option values", () => {
    const store = memoryStorage();
    store.setItem("at_pending:att_bad", "{not-json");
    expect(readPendingAnswers("att_bad", store)).toEqual({});

    store.setItem("at_pending:att_mixed", JSON.stringify({ q1: 0, q2: 99, q3: "x", q4: null }));
    expect(readPendingAnswers("att_mixed", store)).toEqual({ q1: 0, q4: null });
  });

  it("merges recovered local answers over server answers and drops unknown questions", () => {
    const { merged, recovered } = mergeRecoveredAnswers(
      { q1: 0, q2: 1 },
      { q2: 3, q3: 2, stale_q: 1 },
      ["q1", "q2", "q3"],
    );
    expect(merged).toEqual({ q1: 0, q2: 3, q3: 2 });
    expect(Object.fromEntries(recovered)).toEqual({ q2: 3, q3: 2 });
  });
});
