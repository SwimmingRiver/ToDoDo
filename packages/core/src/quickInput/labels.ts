import { WEEKDAY_LABELS } from "../recurring/recurrenceForm";

/** 날짜 칩 라벨. 상대어(word)가 있으면 앞에 붙이고, until이면 "마감 · "을 붙인다. */
export const formatDateLabel = (date: Date, word?: string, until?: boolean): string => {
  const base = `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAY_LABELS[date.getDay()]})`;
  const body = word ? `${word} · ${base}` : base;
  return until ? `마감 · ${body}` : body;
};
