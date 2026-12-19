import { WEEKDAY_LABELS } from "../recurring/recurrenceForm";

/** 날짜 칩 라벨. 상대어(word)가 있으면 앞에 붙이고, until이면 "마감 · "을 붙인다. */
export const formatDateLabel = (date: Date, word?: string, until?: boolean): string => {
  const base = `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAY_LABELS[date.getDay()]})`;
  const body = word ? `${word} · ${base}` : base;
  return until ? `마감 · ${body}` : body;
};

/** 시간 칩 라벨. 12시간제 "오후 3:00" 형식. */
export const formatTimeLabel = (hour: number, minute: number): string => {
  const h12 = hour % 12 || 12;
  return `${hour < 12 ? "오전" : "오후"} ${h12}:${String(minute).padStart(2, "0")}`;
};
