/** [startMs, endMs) 구간이 KST 하루. */
export interface KstDayRange {
    date: string;
    startMs: number;
    endMs: number;
}
/** epoch ms가 속한 KST 날짜("YYYY-MM-DD"). ms+9h를 UTC 게터로 읽는다. */
export declare function kstDateOf(ms: number): string;
/** now 기준 KST 하루 범위. offsetDays 기본 -1 = 어제, 0 = 오늘. */
export declare function kstDayRange(now: Date, offsetDays?: number): KstDayRange;
