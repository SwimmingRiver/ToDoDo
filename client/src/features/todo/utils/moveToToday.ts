import { isTodoMissed } from "@/shared/utils/due";
import type { Todo } from "../types/todo.type";
import { getTodoDateValidationError } from "./todoDateValidation";

export interface MoveToTodayPatch {
  id: string;
  dueAt: string | null;
  startAt: string | null;
  prev: { dueAt: string | null; startAt: string | null };
}

/**
 * 놓친 일을 "오늘로 옮길" 새 날짜 값을 계산한다(쓰기 없음).
 * - 마감 있음: 오늘 로컬 날짜 + 원래 로컬 시각(시·분·초·밀리초), 시작은 그대로.
 * - 마감 없고 시작만: 시작을 오늘 로컬 00:00으로, 마감은 null 유지.
 * - 반복 회차, 또는 시작 > 새 마감이 되는 항목은 옮기지 않고 skipped(id)로 돌려준다.
 * - 완료·보관·아직 지나지 않은 항목은 대상이 아니라 어디에도 넣지 않는다.
 * 저장값은 UTC ISO지만 날짜 계산은 모두 로컬 getter/setter로 한다.
 */
export function planMoveToToday(
  todos: Todo[],
  now: Date = new Date(),
): { patches: MoveToTodayPatch[]; skipped: string[] } {
  const patches: MoveToTodayPatch[] = [];
  const skipped: string[] = [];

  for (const todo of todos) {
    // isTodoMissed는 반복 회차를 항상 제외하므로, 반복 여부를 뺀 채로 "지났는가"만 판정한다.
    if (!isTodoMissed({ ...todo, recurrenceId: null }, now)) continue;

    if (todo.recurrenceId) {
      skipped.push(todo.id);
      continue;
    }

    const next = new Date(now);
    let dueAt: string | null = todo.dueAt;
    let startAt: string | null = todo.startAt;

    if (todo.dueAt) {
      const d = new Date(todo.dueAt);
      next.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
      dueAt = next.toISOString();
    } else {
      next.setHours(0, 0, 0, 0);
      startAt = next.toISOString();
    }

    if (getTodoDateValidationError(startAt, dueAt)) {
      skipped.push(todo.id);
      continue;
    }

    patches.push({
      id: todo.id,
      dueAt,
      startAt,
      prev: { dueAt: todo.dueAt, startAt: todo.startAt },
    });
  }

  return { patches, skipped };
}
