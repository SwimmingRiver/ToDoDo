import { parseLocalDateOnly, isSameLocalDay } from "./dateRange";

const WEEKDAY_LABELS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/**
 * 날짜 타이틀 포맷. 오늘이면 "6월 15일, 오늘", 아니면 "6월 16일, 화요일".
 */
export function formatTodayLabel(date: string): string {
  const target = parseLocalDateOnly(date);
  const today = new Date();

  const month = target.getMonth() + 1;
  const day = target.getDate();
  const datePart = `${month}월 ${day}일`;

  if (isSameLocalDay(target, today)) {
    return `${datePart}, 오늘`;
  }

  const weekday = WEEKDAY_LABELS[target.getDay()];
  return `${datePart}, ${weekday}`;
}

/**
 * 마감 시각 포맷. 24시간제 "14:30"(배지 폭을 줄이려고 오전/오후 대신 사용). dueAt이 자정(00:00, 시간 정보 없음으로 간주)이면 null.
 */
export function formatDueTime(dueAt: string): string | null {
  const due = new Date(dueAt);
  const hours = due.getHours();
  const minutes = due.getMinutes();

  if (hours === 0 && minutes === 0) {
    return null;
  }

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** UTC ISO → 로컬 달력 기준 "6월 20일"(문자열을 자르지 않고 로컬 게터로 뽑는다). */
export const formatMonthDay = (iso: string): string => {
  const date = new Date(iso);
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
};
