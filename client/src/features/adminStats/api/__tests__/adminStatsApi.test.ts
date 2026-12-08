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

  // Firestore는 문서 ID 범위 조건과 문서 ID 내림차순 정렬을 함께 쓰면 거부한다
  // ("descending key scans" 미지원, failed-precondition). 그래서 오름차순으로 받아 뒤집는다.
  it("adminStats 컬렉션을 sinceDate 이상·문서 ID 오름차순으로 조회하고 최신순으로 뒤집는다(개수 제한 없음)", async () => {
    m.getDocs.mockResolvedValue({
      docs: [
        { data: () => ({ date: "2026-12-27" }) },
        { data: () => ({ date: "2026-12-28" }) },
      ],
    });
    const res = await listAdminStats("2026-12-01");
    expect(m.collection).toHaveBeenCalledWith({}, "adminStats");
    expect(m.where).toHaveBeenCalledWith("__name__", ">=", "2026-12-01");
    expect(m.orderBy).toHaveBeenCalledWith("__name__", "asc");
    expect(res.map((s) => s.date)).toEqual(["2026-12-28", "2026-12-27"]);
  });
});
