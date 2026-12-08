import type { AdminStatsSnapshot } from "./types.js";

export type RollupUnit = "day" | "week" | "month";

export interface StatsRow {
  label: string; // day "12-28", week "12-22 주"(월요일 시작), month "2026-12"
  missingDays: number; // 구간 안 스냅샷 없는 날 수
  snapshot: AdminStatsSnapshot | null; // 구간 전부 없으면 null
  paidNetChange: number | null; // activePaid 합 − 직전(더 오래된) 구간 activePaid 합, 없으면 null
}

// YYYY-MM-DD 문자열만으로 계산한다(로컬 타임존 게터 금지).
const mondayOf = (date: string): string => {
  const [y, m, d] = date.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = new Date(t).getUTCDay(); // 0=일
  return new Date(t - ((dow + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
};

const groupKey = (date: string, unit: RollupUnit): string =>
  unit === "day" ? date : unit === "week" ? mondayOf(date) : date.slice(0, 7);

/** date가 속한 구간의 첫 날(day=그대로, week=월요일, month=1일). 문자열/UTC 계산만 쓴다. */
export const periodStart = (date: string, unit: RollupUnit): string =>
  unit === "day" ? date : unit === "week" ? mondayOf(date) : `${date.slice(0, 7)}-01`;

const labelOf = (key: string, unit: RollupUnit): string =>
  unit === "month" ? key : unit === "week" ? `${key.slice(5)} 주` : key.slice(5);

const paidSum = (s: AdminStatsSnapshot): number =>
  s.billing.activePaid.paddle + s.billing.activePaid.apple + s.billing.activePaid.google;

/** 합산 필드는 합, 시점 필드는 가장 최근 날 값으로 구간 스냅샷을 만든다. snaps는 최신순. */
const combine = (snaps: AdminStatsSnapshot[]): AdminStatsSnapshot => {
  const latest = snaps[0];
  const sum = (pick: (s: AdminStatsSnapshot) => number) => snaps.reduce((a, s) => a + pick(s), 0);
  return {
    version: 1,
    date: latest.date,
    signups: {
      total: sum((s) => s.signups.total),
      google: sum((s) => s.signups.google),
      apple: sum((s) => s.signups.apple),
    },
    active: { ...latest.active },
    returning: {
      cohortSize: sum((s) => s.returning.cohortSize),
      returned: sum((s) => s.returning.returned),
    },
    users: { ...latest.users },
    billing: {
      trialStarted: {
        web: sum((s) => s.billing.trialStarted.web),
        apple: sum((s) => s.billing.trialStarted.apple),
        google: sum((s) => s.billing.trialStarted.google),
      },
      trialing: { ...latest.billing.trialing },
      activePaid: { ...latest.billing.activePaid },
      cancelScheduled: latest.billing.cancelScheduled,
    },
    todos: { created: sum((s) => s.todos.created) },
    meta: { ...latest.meta },
  };
};

/** dates는 내림차순(최신 먼저). 결과 행도 최신순. */
export function rollupSnapshots(
  dates: string[],
  byDate: Map<string, AdminStatsSnapshot>,
  unit: RollupUnit,
): StatsRow[] {
  const groups = new Map<string, string[]>();
  for (const date of dates) {
    const key = groupKey(date, unit);
    const list = groups.get(key);
    if (list) list.push(date);
    else groups.set(key, [date]);
  }

  const rows = [...groups.entries()].map(([key, groupDates]) => {
    const present = groupDates
      .map((d) => byDate.get(d))
      .filter((s): s is AdminStatsSnapshot => s !== undefined)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    return {
      label: labelOf(key, unit),
      missingDays: groupDates.length - present.length,
      snapshot: present.length > 0 ? combine(present) : null,
      paidNetChange: null as number | null,
    };
  });

  return rows.map((row, i) => {
    const prev = rows[i + 1]?.snapshot;
    const paidNetChange = row.snapshot && prev ? paidSum(row.snapshot) - paidSum(prev) : null;
    return { ...row, paidNetChange };
  });
}
