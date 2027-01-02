import { useCallback, useMemo, useState } from "react";
import type { Todo } from "@/features/todo/types";
import { planMoveToToday } from "@/features/todo/utils/moveToToday";
import { isTodoMissed } from "@/shared/utils/due";

/** 오늘에서 days일 전의 로컬 자정. 시작일만 있는 할 일의 저장 형식과 같다. */
const localMidnightDaysAgo = (days: number): string => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date.toISOString();
};

/**
 * 게스트 체험용 시드 데이터. 모두 dueAt: null이라 배지/시간 표시 없이 깔끔하게 렌더된다.
 * "오늘로 옮기기"를 바로 해 볼 수 있게 놓친 일 2개를 넣는다. 마감이 있으면 옮긴 직후
 * "N시간 지남"이 뜰 수 있어 시작일만 지난 것으로 둔다.
 * 이 훅은 완전히 독립된 로컬 상태로, 실제 useGetTodos/useTodayTodos(Firebase 의존)를
 * 절대 import하지 않는다 — 실 서비스 데이터 경로와 섞이지 않아야 한다는 요구사항.
 */
const seedGuestTodos = (): Todo[] => {
  const now = new Date().toISOString();

  const base: Omit<Todo, "id" | "title" | "status" | "order" | "doneAt"> = {
    userId: "guest",
    priority: "medium",
    startAt: null,
    dueAt: null,
    parentId: null,
    recurrence: null,
    recurrenceId: null,
    createdAt: now,
    updatedAt: now,
  };

  return [
    { ...base, id: "guest-3", title: "30분 걷기", status: "todo", order: 3, doneAt: null, startAt: localMidnightDaysAgo(1) },
    { ...base, id: "guest-4", title: "읽던 책 마저 읽기", status: "todo", order: 4, doneAt: null, startAt: localMidnightDaysAgo(3) },
    { ...base, id: "guest-0", title: "ToDoDo 둘러보기", status: "done", order: 0, doneAt: now },
    { ...base, id: "guest-1", title: "할 일 추가해보기", status: "todo", order: 1, doneAt: null },
    { ...base, id: "guest-2", title: "완료 체크해보기", status: "todo", order: 2, doneAt: null },
  ];
};

interface UseGuestTodosResult {
  todos: Todo[];
  /** 날짜가 지난 미완료. 실제 오늘 화면처럼 진행률에는 넣지 않는다. */
  missedTodos: Todo[];
  inProgressTodos: Todo[];
  doneTodos: Todo[];
  doneCount: number;
  totalCount: number;
  addTodo: (title: string) => void;
  toggleDone: (todo: Todo) => void;
  deleteTodo: (todo: Todo) => void;
  moveToToday: (todos: Todo[]) => void;
}

/**
 * 게스트 체험 모드용 순수 로컬 상태 훅. useState로만 관리하며 localStorage/sessionStorage
 * 등 영속화 로직을 절대 추가하지 않는다 — 새로고침 시 완전 초기화가 요구사항이다.
 */
export const useGuestTodos = (): UseGuestTodosResult => {
  const [todos, setTodos] = useState<Todo[]>(() => seedGuestTodos());

  const addTodo = useCallback((title: string) => {
    const trimmed = title.trim();
    if (trimmed === "") return;

    const now = new Date().toISOString();
    setTodos((prev) => [
      {
        id: `guest-${crypto.randomUUID()}`,
        userId: "guest",
        title: trimmed,
        status: "todo",
        priority: "medium",
        startAt: null,
        dueAt: null,
        doneAt: null,
        parentId: null,
        order: prev.length,
        recurrence: null,
        recurrenceId: null,
        createdAt: now,
        updatedAt: now,
      },
      ...prev,
    ]);
  }, []);

  // 기존 useTodayTodos.toggleDone과 동일한 로직(상태 토글 + doneAt 세팅/해제)을 로컬 배열에 적용.
  const toggleDone = useCallback((todo: Todo) => {
    setTodos((prev) =>
      prev.map((item) => {
        if (item.id !== todo.id) return item;
        const isDone = item.status === "done";
        return {
          ...item,
          status: isDone ? "todo" : "done",
          doneAt: isDone ? null : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  }, []);

  const deleteTodo = useCallback((todo: Todo) => {
    setTodos((prev) => prev.filter((item) => item.id !== todo.id));
  }, []);

  // 날짜 계산은 실제 서비스와 같은 규칙(planMoveToToday)을 쓰고, 결과만 로컬 배열에 적용한다.
  const moveToToday = useCallback((targets: Todo[]) => {
    const patchById = new Map(
      planMoveToToday(targets).patches.map(({ id, dueAt, startAt }) => [id, { dueAt, startAt }]),
    );
    setTodos((prev) => prev.map((item) => ({ ...item, ...patchById.get(item.id) })));
  }, []);

  const missedTodos = useMemo(() => todos.filter((todo) => isTodoMissed(todo)), [todos]);

  const inProgressTodos = useMemo(
    () => todos.filter((todo) => todo.status !== "done" && !isTodoMissed(todo)),
    [todos],
  );

  const doneTodos = useMemo(
    () =>
      todos
        .filter((todo) => todo.status === "done")
        .sort((a, b) => {
          const aTime = a.doneAt ? new Date(a.doneAt).getTime() : 0;
          const bTime = b.doneAt ? new Date(b.doneAt).getTime() : 0;
          return bTime - aTime;
        }),
    [todos],
  );

  return {
    todos,
    missedTodos,
    inProgressTodos,
    doneTodos,
    doneCount: doneTodos.length,
    totalCount: inProgressTodos.length + doneTodos.length,
    addTodo,
    toggleDone,
    deleteTodo,
    moveToToday,
  };
};

export type { UseGuestTodosResult };
