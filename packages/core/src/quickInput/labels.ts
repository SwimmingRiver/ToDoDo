import { WEEKDAY_LABELS } from "../recurring/recurrenceForm";

/** 날짜 칩 라벨. 상대어(word)가 있으면 앞에 붙이고, until이면 "마감 · "을 붙인다. */
export const formatDateLabel = (date: Date, word?: string, until?: boolean): string => {
  const base = `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAY_LABELS[date.getDay()]})`;
  const body = word ? `${word} · ${base}` : base;
  return until ? `마감 · ${body}` : body;
};

/** 시간 칩 라벨. 12시간제 "오후 3:00" 형식. until이면 날짜 칩처럼 "마감 · "을 붙인다. */
export const formatTimeLabel = (hour: number, minute: number, until?: boolean): string => {
  const h12 = hour % 12 || 12;
  const body = `${hour < 12 ? "오전" : "오후"} ${h12}:${String(minute).padStart(2, "0")}`;
  return until ? `마감 · ${body}` : body;
};

/** 반복 칩 라벨. */
export const formatRecurrenceLabel = (
  r:
    | { type: "daily" }
    | { type: "weekly"; weekdays?: number[]; word?: "평일" | "주말" }
    | { type: "monthly"; monthDay?: number },
): string => {
  if (r.type === "daily") return "매일";
  if (r.type === "monthly") return r.monthDay ? `매달 ${r.monthDay}일` : "매달";
  if (r.word) return `${r.word}마다`;
  const days = r.weekdays ?? [];
  if (days.length === 0) return "매주";
  if (days.length === 1) return `매주 ${WEEKDAY_LABELS[days[0]]}요일`;
  return `매주 ${days.map((d) => WEEKDAY_LABELS[d]).join("·")}`;
};

const UNTIL_PREFIX = "마감 · ";

/**
 * 반복 칩이 있을 때의 라벨. 반복 안의 "까지"는 마감이 아니다:
 * 시간은 시각일 뿐이라 "마감 · "을 떼고, 날짜는 반복 종료일이라 "종료 · "으로 바꾼다.
 */
export const relabelForRecurrence = (kind: "recurrence" | "date" | "time", label: string): string => {
  if (!label.startsWith(UNTIL_PREFIX)) return label;
  const body = label.slice(UNTIL_PREFIX.length);
  if (kind === "time") return body;
  if (kind === "date") return `종료 · ${body}`;
  return label;
};
