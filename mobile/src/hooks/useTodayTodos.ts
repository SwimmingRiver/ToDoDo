import { useCallback, useMemo } from "react";
import type { Todo } from "@tododo/core";
import { useTodos } from "./useTodos";
import { useUpdateTodo } from "./useUpdateTodo";
import { getDaysLeft, getMissedBaseDate, isPastDateTodo, isTodoMissed } from "../shared/utils/due";
import { getStripDates, isDateInTodoRange, toDateKey, toDateKeyFromISO, type DayMarker } from "../shared/utils/dateRange";

export type { DayMarker };

export type DateKind = "today" | "past" | "future";

export interface UseTodayTodosResult {
  dateKind: DateKind;
  /** 오늘 화면에서만 채운다. 범위 밖이면서 날짜가 지난 미완료(최근 것부터). */
  missedTodos: Todo[];
  inProgressTodos: Todo[];
  doneTodos: Todo[];
  doneCount: number;
  totalCount: number;
  markers: Record<string, DayMarker>;
  isLoading: boolean;
  /** 보여줄 목록이 아예 없을 때만 true. 받아 둔 목록이 있으면 재조회 실패로 화면을 비우지 않는다. */
  isError: boolean;
  refetch: ReturnType<typeof useTodos>["refetch"];
  toggleDone: (todo: Todo) => void;
}

/**
 * 선택된 날짜가 startAt~dueAt 구간에 포함되는 todo(isDateInTodoRange)를
 * 진행중/완료로 분리하고, 주간 스트립용 마커와 완료율을 계산한다.
 * 웹 client/src/features/today/hooks/useTodayTodos.ts와 동일 정책.
 */
export const useTodayTodos = (selectedDate: string, windowStart: string): UseTodayTodosResult => {
  const { data: todos, isLoading, isError, refetch } = useTodos();
  const { mutate: updateTodo } = useUpdateTodo();

  // 자정을 넘겨 화면을 열어 둔 채여도 어제 기준 판정이 남지 않도록 오늘 키를 렌더마다
  // 계산하고 메모이즈 의존성에 넣는다.
  const todayKey = toDateKey(new Date());
  const dateKind: DateKind = selectedDate === todayKey ? "today" : selectedDate < todayKey ? "past" : "future";

  const todosForSelectedDate = useMemo(() => {
    if (!todos) return [];
    return todos.filter((todo) => isDateInTodoRange(selectedDate, todo));
  }, [todos, selectedDate]);

  const inProgressTodos = useMemo(
    () => todosForSelectedDate.filter((todo) => todo.status !== "done"),
    [todosForSelectedDate],
  );

  // 오늘이 아니면 놓친 일을 만들지 않는다. 오늘 범위에 이미 든 항목은 제외해 중복을 막는다.
  const missedTodos = useMemo(() => {
    if (dateKind !== "today" || !todos) return [];
    return todos
      .filter((todo) => isTodoMissed(todo) && !isDateInTodoRange(selectedDate, todo))
      .sort((a, b) => (getMissedBaseDate(b) as string).localeCompare(getMissedBaseDate(a) as string));
    // isTodoMissed가 내부에서 시계(new Date())를 읽어 todos/selectedDate가 그대로여도
    // 결과가 달라지므로, 자정 경계에서 재평가되도록 todayKey를 의존성에 둔다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos, selectedDate, dateKind, todayKey]);

  // 오늘 끝낸 놓친 일: 체크하면 놓친 일에서 사라지므로 완료·진행률에 합쳐 성취로 남긴다.
  const doneMissedToday = useMemo(() => {
    if (dateKind !== "today" || !todos) return [];
    return todos.filter(
      (todo) =>
        todo.status === "done" &&
        !!todo.doneAt &&
        toDateKeyFromISO(todo.doneAt) === todayKey &&
        !todo.overdueArchived &&
        !todo.recurrenceId &&
        isPastDateTodo(todo) &&
        !isDateInTodoRange(selectedDate, todo),
    );
  }, [todos, selectedDate, dateKind, todayKey]);

  const doneTodos = useMemo(
    () =>
      [...todosForSelectedDate.filter((todo) => todo.status === "done"), ...doneMissedToday].sort((a, b) => {
        const aTime = a.doneAt ? new Date(a.doneAt).getTime() : 0;
        const bTime = b.doneAt ? new Date(b.doneAt).getTime() : 0;
        return bTime - aTime;
      }),
    [todosForSelectedDate, doneMissedToday],
  );

  // 마커는 의도적으로 dueAt 단독 기준을 유지한다(range 포함으로 확장 안 함) —
  // "마감 임박(빨간 점)"은 여전히 dueAt 기준 위험도 신호다(스펙 결정 사항).
  const markers = useMemo(() => {
    const stripDateKeys = getStripDates(windowStart).map(toDateKey);
    const result: Record<string, DayMarker> = {};

    for (const dateKey of stripDateKeys) {
      const todosOnDate = (todos ?? []).filter((todo) => {
        if (!todo.dueAt) return false;
        return toDateKeyFromISO(todo.dueAt) === dateKey;
      });

      if (todosOnDate.length === 0) {
        result[dateKey] = "none";
        continue;
      }

      const hasDanger = todosOnDate.some(
        (todo) => todo.status !== "done" && getDaysLeft(todo.dueAt as string) <= 0,
      );
      result[dateKey] = hasDanger ? "danger" : "normal";
    }

    return result;
  }, [todos, windowStart]);

  // useUpdateTodo의 mutate 시그니처는 { id, fields, title } 형태다(웹의 "Todo 전체를
  // 넘기는" 시그니처와 다르다 — mobile/src/hooks/useUpdateTodo.ts 확인됨).
  const toggleDone = useCallback(
    (todo: Todo) => {
      const isDone = todo.status === "done";
      updateTodo({
        id: todo.id,
        fields: { status: isDone ? "todo" : "done", doneAt: isDone ? null : new Date().toISOString() },
        title: todo.title,
      });
    },
    [updateTodo],
  );

  return {
    dateKind,
    missedTodos,
    inProgressTodos,
    doneTodos,
    doneCount: doneTodos.length,
    totalCount: todosForSelectedDate.length + doneMissedToday.length,
    markers,
    isLoading,
    isError: isError && !todos,
    refetch,
    toggleDone,
  };
};
