import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  getDocs: vi.fn(),
  collection: vi.fn((_db: unknown, name: string) => ({ name })),
  query: vi.fn((...a: unknown[]) => ({ q: a })),
  orderBy: vi.fn((f: unknown, d: string) => ({ orderBy: [f, d] })),
  where: vi.fn((f: unknown, op: string, v: string) => ({ where: [f, op, v] })),
  documentId: vi.fn(() => "__name__"),
}));

vi.mock("firebase/firestore", () => m);
vi.mock("@/shared/lib/firestore", () => ({ db: {} }));

import { listAdminStats } from "../adminStatsApi";

describe("adminStatsApi", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adminStats 컬렉션을 sinceDate 이상·문서 ID 내림차순으로 조회한다(개수 제한 없음)", async () => {
    m.getDocs.mockResolvedValue({
      docs: [
        { data: () => ({ date: "2026-12-28" }) },
        { data: () => ({ date: "2026-12-27" }) },
      ],
    });
    const res = await listAdminStats("2026-12-01");
    expect(m.collection).toHaveBeenCalledWith({}, "adminStats");
    expect(m.where).toHaveBeenCalledWith("__name__", ">=", "2026-12-01");
    expect(m.orderBy).toHaveBeenCalledWith("__name__", "desc");
    expect(res.map((s) => s.date)).toEqual(["2026-12-28", "2026-12-27"]);
  });
});
