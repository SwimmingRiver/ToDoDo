// KST(UTC+9, DST 없음) 하루 경계 계산. 로컬 타임존 게터는 쓰지 않는다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** [startMs, endMs) 구간이 KST 하루. */
export interface KstDayRange {
  date: string;
  startMs: number;
  endMs: number;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** epoch ms가 속한 KST 날짜("YYYY-MM-DD"). ms+9h를 UTC 게터로 읽는다. */
export function kstDateOf(ms: number): string {
  const d = new Date(ms + KST_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** now 기준 KST 하루 범위. offsetDays 기본 -1 = 어제, 0 = 오늘. */
export function kstDayRange(now: Date, offsetDays = -1): KstDayRange {
  const shifted = new Date(now.getTime() + KST_OFFSET_MS);
  const todayStartMs =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - KST_OFFSET_MS;
  const startMs = todayStartMs + offsetDays * DAY_MS;
  return { date: kstDateOf(startMs), startMs, endMs: startMs + DAY_MS };
}
