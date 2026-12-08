import type { AdminStatsSnapshot } from "./types.js";
export type RollupUnit = "day" | "week" | "month";
export interface StatsRow {
    label: string;
    missingDays: number;
    snapshot: AdminStatsSnapshot | null;
    paidNetChange: number | null;
}
/** date가 속한 구간의 첫 날(day=그대로, week=월요일, month=1일). 문자열/UTC 계산만 쓴다. */
export declare const periodStart: (date: string, unit: RollupUnit) => string;
/** dates는 내림차순(최신 먼저). 결과 행도 최신순. */
export declare function rollupSnapshots(dates: string[], byDate: Map<string, AdminStatsSnapshot>, unit: RollupUnit): StatsRow[];
