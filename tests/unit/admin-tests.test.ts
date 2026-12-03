import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  attemptDeleteMany: vi.fn(),
  testDelete: vi.fn(),
  testUpdate: vi.fn(),
  questionAggregate: vi.fn(),
  clearCache: vi.fn(),
}));

const tx = {
  test: { findUnique: mocks.findUnique, delete: mocks.testDelete, update: mocks.testUpdate },
  attempt: { deleteMany: mocks.attemptDeleteMany },
  question: { aggregate: mocks.questionAggregate },
};

vi.mock("@/lib/db", () => ({
  db: { $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) },
}));
vi.mock("@/lib/question-cache", () => ({ clearOptionCountsCache: mocks.clearCache }));

import { deleteTestCascade, syncTestTotalMarks } from "@/lib/admin-tests";

describe("admin-tests helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns false and skips cache clear when deleting a missing test", async () => {
    mocks.findUnique.mockResolvedValue(null);
    expect(await deleteTestCascade("missing")).toBe(false);
    expect(mocks.attemptDeleteMany).not.toHaveBeenCalled();
    expect(mocks.testDelete).not.toHaveBeenCalled();
    expect(mocks.clearCache).not.toHaveBeenCalled();
  });

  it("deletes attempts before test and clears question caches", async () => {
    mocks.findUnique.mockResolvedValue({ id: "t1" });
    expect(await deleteTestCascade("t1")).toBe(true);
    expect(mocks.attemptDeleteMany).toHaveBeenCalledWith({ where: { testId: "t1" } });
    expect(mocks.testDelete).toHaveBeenCalledWith({ where: { id: "t1" } });
    expect(mocks.clearCache).toHaveBeenCalledOnce();
  });

  it("recomputes totalMarks from question sum", async () => {
    mocks.questionAggregate.mockResolvedValue({ _sum: { marks: 25 } });
    expect(await syncTestTotalMarks(tx as never, "t1")).toBe(25);
    expect(mocks.testUpdate).toHaveBeenCalledWith({ where: { id: "t1" }, data: { totalMarks: 25 } });

    mocks.questionAggregate.mockResolvedValue({ _sum: { marks: null } });
    expect(await syncTestTotalMarks(tx as never, "t1")).toBe(0);
    expect(mocks.testUpdate).toHaveBeenLastCalledWith({ where: { id: "t1" }, data: { totalMarks: 0 } });
  });
});
