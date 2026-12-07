import type { AdminStatsSnapshot } from "./types.js";
export type RollupUnit = "day" | "week" | "month";
export interface StatsRow {
    label: string;
    missingDays: number;
    snapshot: AdminStatsSnapshot | null;
    paidNetChange: number | null;
}
/** dates는 내림차순(최신 먼저). 결과 행도 최신순. */
export declare function rollupSnapshots(dates: string[], byDate: Map<string, AdminStatsSnapshot>, unit: RollupUnit): StatsRow[];
