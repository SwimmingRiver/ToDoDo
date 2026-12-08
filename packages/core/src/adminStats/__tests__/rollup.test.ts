import { describe, it, expect } from "vitest";
import { rollupSnapshots, periodStart } from "../rollup.js";
import type { AdminStatsSnapshot } from "../types.js";

const snap = (date: string, o: { paid?: number; n?: number } = {}): AdminStatsSnapshot => {
  const n = o.n ?? 1;
  return {
    version: 1,
    date,
    signups: { total: n * 3, google: n, apple: n * 2 },
    active: { d1: n * 10, d7: n * 20, d30: n * 30 },
    returning: { cohortSize: n * 4, returned: n },
    users: { total: n * 100 },
    billing: {
      trialStarted: { web: n, apple: n * 2, google: n * 3 },
      trialing: { web: n, apple: 0, google: 0 },
      activePaid: { paddle: o.paid ?? 0, apple: 0, google: 0 },
      cancelScheduled: n,
    },
    todos: { created: n * 7 },
    meta: { generatedAt: `${date}T15:10:00.000Z`, durationMs: n },
  };
};
const mapOf = (...s: AdminStatsSnapshot[]) => new Map(s.map((x) => [x.date, x]));

describe("rollupSnapshots", () => {
  it("day: 날짜마다 1행, 없는 날은 snapshot null·missingDays 1", () => {
    const rows = rollupSnapshots(["2026-12-29", "2026-12-28"], mapOf(snap("2026-12-28")), "day");
    expect(rows.map((r) => r.label)).toEqual(["12-29", "12-28"]);
    expect(rows[0]).toMatchObject({ snapshot: null, missingDays: 1 });
    expect(rows[1].snapshot?.date).toBe("2026-12-28");
    expect(rows[1].missingDays).toBe(0);
  });

  it("week: 월요일 시작, 합산 필드는 합·시점 필드는 마지막 날 값·returning은 각각 합", () => {
    // 2026-12-27 일, 12-28 월, 12-29 화, 12-30 수
    const dates = ["2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27"];
    const rows = rollupSnapshots(dates, mapOf(snap("2026-12-30", { n: 3 }), snap("2026-12-28", { n: 1 }), snap("2026-12-27", { n: 2 })), "week");
    expect(rows.map((r) => r.label)).toEqual(["12-28 주", "12-21 주"]);
    const s = rows[0].snapshot!;
    expect(rows[0].missingDays).toBe(1);
    expect(s.date).toBe("2026-12-30");
    expect(s.signups).toEqual({ total: 12, google: 4, apple: 8 });
    expect(s.billing.trialStarted).toEqual({ web: 4, apple: 8, google: 12 });
    expect(s.todos.created).toBe(28);
    expect(s.active).toEqual({ d1: 30, d7: 60, d30: 90 });
    expect(s.users.total).toBe(300);
    expect(s.billing.trialing.web).toBe(3);
    expect(s.billing.cancelScheduled).toBe(3);
    expect(s.returning).toEqual({ cohortSize: 16, returned: 4 });
    expect(s.meta.durationMs).toBe(3);
    expect(rows[1].snapshot?.date).toBe("2026-12-27");
  });

  it("month: YYYY-MM 라벨, 전부 없는 구간은 snapshot null", () => {
    const rows = rollupSnapshots(["2027-01-01", "2026-12-31", "2026-12-30"], mapOf(snap("2026-12-31"), snap("2026-12-30")), "month");
    expect(rows.map((r) => r.label)).toEqual(["2027-01", "2026-12"]);
    expect(rows[0]).toMatchObject({ snapshot: null, missingDays: 1 });
    expect(rows[1].snapshot?.signups.total).toBe(6);
  });

  it("paidNetChange: 직전 행 대비 activePaid 합 차이, 직전이 null이거나 없으면 null", () => {
    const dates = ["2026-12-29", "2026-12-28", "2026-12-27", "2026-12-26"];
    const rows = rollupSnapshots(dates, mapOf(snap("2026-12-29", { paid: 5 }), snap("2026-12-28", { paid: 3 }), snap("2026-12-26", { paid: 1 })), "day");
    expect(rows.map((r) => r.paidNetChange)).toEqual([2, null, null, null]);
    // 12-28 vs 12-27(null) -> null, 12-26 oldest -> null
  });

  it("paidNetChange는 paddle+apple+google 합이고 음수도 허용", () => {
    const a = snap("2026-12-29");
    a.billing.activePaid = { paddle: 1, apple: 1, google: 0 };
    const b = snap("2026-12-28");
    b.billing.activePaid = { paddle: 2, apple: 1, google: 1 };
    const rows = rollupSnapshots(["2026-12-29", "2026-12-28"], mapOf(a, b), "day");
    expect(rows[0].paidNetChange).toBe(-2);
  });
});

describe("periodStart", () => {
  it("day는 그대로, week는 월요일, month는 1일", () => {
    expect(periodStart("2026-12-30", "day")).toBe("2026-12-30");
    expect(periodStart("2026-12-30", "week")).toBe("2026-12-28"); // 수요일 -> 월요일
    expect(periodStart("2026-12-28", "week")).toBe("2026-12-28");
    expect(periodStart("2026-12-27", "week")).toBe("2026-12-21"); // 일요일
    expect(periodStart("2027-01-01", "week")).toBe("2026-12-28"); // 연도 경계
    expect(periodStart("2026-12-30", "month")).toBe("2026-12-01");
    expect(periodStart("2027-01-01", "month")).toBe("2027-01-01");
  });
});
