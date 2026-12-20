import type { Todo } from "../types";
import { toDateKey } from "@/shared/utils/date";
import { isDateInTodoRange } from "@/shared/utils/dateRange";
import { getDaysLeft, getMissedBaseDate, isTodoMissed } from "@/shared/utils/due";

export type ListSectionId = "overdue" | "today" | "tomorrow" | "thisWeek" | "later" | "undated";

export interface ListSection {
  id: ListSectionId;
  title: string;
  todos: Todo[];
}

const SECTION_ORDER: { id: ListSectionId; title: string }[] = [
  { id: "overdue", title: "기한 지남" },
  { id: "today", title: "오늘" },
  { id: "tomorrow", title: "내일" },
  { id: "thisWeek", title: "이번 주" },
  { id: "later", title: "나중에" },
  { id: "undated", title: "날짜 없음" },
];

function classify(todo: Todo, now: Date): ListSectionId {
  if (isTodoMissed(todo, now)) return "overdue";
  const base = getMissedBaseDate(todo);
  if (!base) return "undated";
  const diff = getDaysLeft(base, now);
  // diff<0은 지난 날짜 반복 대표(overdue에서 제외된 것)도 today로 모은다.
  if (diff <= 0 || isDateInTodoRange(toDateKey(now), todo)) return "today";
  // 내일은 요일과 무관하게 따로 모은다(일요일에도 월요일 마감이 "나중에"로 밀리지 않는다).
  if (diff === 1) return "tomorrow";
  // 이번 주 = 모레 ~ 이번 주 일요일. 토·일요일에는 비어 있고, 빈 구간은 결과에서 빠진다.
  if (diff <= (7 - now.getDay()) % 7) return "thisWeek";
  return "later";
}

/** 활성 루트 목록을 시간 구간으로 나눈다. 비어 있지 않은 구간만, 고정 순서로 반환한다. */
export function buildListSections(todos: Todo[], now: Date = new Date()): ListSection[] {
  const buckets = new Map<ListSectionId, Todo[]>();
  for (const todo of todos) {
    const id = classify(todo, now);
    const list = buckets.get(id);
    if (list) list.push(todo);
    else buckets.set(id, [todo]);
  }
  return SECTION_ORDER.flatMap(({ id, title }) => {
    const list = buckets.get(id);
    return list ? [{ id, title, todos: list }] : [];
  });
}
