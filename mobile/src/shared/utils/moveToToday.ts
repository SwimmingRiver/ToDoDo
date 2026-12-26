import type { Todo } from "@tododo/core";
import { isTodoMissed } from "./due";
import { getTodoDateValidationError } from "./todoDateValidation";

export interface MoveToTodayPatch {
  id: string;
  dueAt: string | null;
  startAt: string | null;
  prev: { dueAt: string | null; startAt: string | null };
}

/**
 * 웹 client/src/features/todo/utils/moveToToday.ts와 같은 규칙(쓰기 없음).
 * - 마감 있음: 오늘 로컬 날짜 + 원래 로컬 시각, 시작은 그대로.
 * - 마감 없고 시작만: 시작을 오늘 로컬 00:00으로, 마감은 null 유지.
 * - 놓친 일이 아닌 것(완료·보관·반복 회차·아직 안 지남)과 시작 > 새 마감이 되는 항목은 뺀다.
 * 저장값은 UTC ISO지만 날짜 계산은 모두 로컬 getter/setter로 한다.
 */
export function planMoveToToday(todos: Todo[], now: Date = new Date()): MoveToTodayPatch[] {
  const patches: MoveToTodayPatch[] = [];

  for (const todo of todos) {
    if (!isTodoMissed(todo, now)) continue;

    const next = new Date(now);
    let { dueAt, startAt } = todo;
    if (todo.dueAt) {
      const due = new Date(todo.dueAt);
      next.setHours(due.getHours(), due.getMinutes(), due.getSeconds(), due.getMilliseconds());
      dueAt = next.toISOString();
    } else {
      next.setHours(0, 0, 0, 0);
      startAt = next.toISOString();
    }

    if (getTodoDateValidationError(startAt, dueAt)) continue;

    patches.push({ id: todo.id, dueAt, startAt, prev: { dueAt: todo.dueAt, startAt: todo.startAt } });
  }

  return patches;
}
