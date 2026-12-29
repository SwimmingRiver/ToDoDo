import { parseLocalDateOnly, isSameLocalDay } from "./date";

const WEEKDAY_LABELS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/**
 * 날짜 타이틀 포맷.
 * - 오늘이면 "6월 15일, 오늘"
 * - 오늘이 아니면 "6월 16일, 화요일"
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
 * 마감 시각 포맷. 24시간제 "14:30" 형태(배지 폭을 줄이려고 오전/오후 표기 대신 사용).
 * dueAt이 자정(00:00, 시간 정보 없음으로 간주)이면 null을 반환한다.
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

/** "12월 24일". 로컬 게터로 표시한다 — UTC 문자열을 잘라 쓰면 KST에서 하루 밀린다. */
export const formatMonthDay = (date: Date): string => `${date.getMonth() + 1}월 ${date.getDate()}일`;
