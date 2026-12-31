import type { QueryClient, QueryKey } from "@tanstack/react-query";
import type { Todo, TodoWrite } from "@tododo/core";
import { UPDATE_TODO_KEY } from "./updateTodoKey";

/** 저장 전에 화면(캐시)에 먼저 반영하고, 실패 시 되돌릴 원본을 돌려준다. */
export const applyTodoWrites = (
  queryClient: QueryClient,
  queryKey: QueryKey,
  writes: TodoWrite[],
): Map<string, Todo> => {
  // updatedAt은 바꾸지 않는다 — 캘린더 동기화가 변경을 알아채는 기준이라, 저장 전에 바꾸면
  // 저장되지 않은 상태가 구글로 나간다.
  const updatesById = new Map(writes.map((write) => [write.id, write.updates]));
  const todos = queryClient.getQueryData<Todo[]>(queryKey) ?? [];
  queryClient.setQueryData<Todo[]>(queryKey, (current) =>
    current?.map((todo) => ({ ...todo, ...updatesById.get(todo.id) })),
  );
  return new Map(todos.filter((todo) => updatesById.has(todo.id)).map((todo) => [todo.id, todo]));
};

/** 목록 전체가 아니라 이번에 바꾼 항목만 되돌린다 — 그 사이 바꾼 다른 할 일은 유지한다. */
export const revertTodos = (queryClient: QueryClient, queryKey: QueryKey, before: Map<string, Todo>): void => {
  queryClient.setQueryData<Todo[]>(queryKey, (todos) => todos?.map((todo) => before.get(todo.id) ?? todo));
};

/**
 * 다른 저장이 남아 있을 때 다시 읽으면, 아직 저장되지 않은 항목이 잠깐 옛 상태로 돌아가 보인다.
 * 마지막 저장이 끝났을 때만 읽는다(이 시점엔 자신도 1로 세어진다).
 */
export const refetchAfterLastSave = (queryClient: QueryClient, queryKey: QueryKey): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) === 1) {
    void queryClient.invalidateQueries({ queryKey });
  }
};
