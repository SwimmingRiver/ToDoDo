import type { QueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";

/** 할 일 수정·실행 취소 mutation이 함께 쓰는 키. 진행 중인 저장이 남았는지 셀 때 쓴다. */
export const UPDATE_TODO_KEY = ["updateTodo"];

const lastSaves = new WeakMap<QueryClient, Promise<unknown>>();

/**
 * 할 일 저장을 누른 순서대로 하나씩 실행한다(화면 반영은 바로 된다). editTodo는 서버를 읽은 뒤 쓰고 읽는
 * 횟수도 경우마다 달라서, 동시에 보내면 완료 직후 누른 "실행 취소"가 먼저 저장되고 완료가 덮을 수 있다.
 * TanStack Query의 scope는 탭이 가려지면 대기 중인 저장을 멈추므로 쓰지 않는다 — 누르고 바로 앱을
 * 나가면 저장되지 않는다.
 */
export const enqueueSave = <T>(queryClient: QueryClient, save: () => Promise<T>): Promise<T> => {
  const run = (lastSaves.get(queryClient) ?? Promise.resolve()).then(save);
  // 앞 저장이 실패해도 다음 저장은 진행한다.
  lastSaves.set(queryClient, run.catch(() => undefined));
  return run;
};

/** 지금까지 누른 저장이 모두 끝날 때까지 기다린다. */
export const waitForSaves = async (queryClient: QueryClient): Promise<void> => {
  await lastSaves.get(queryClient);
};

const invalidateTodos = (queryClient: QueryClient): void => {
  void queryClient.invalidateQueries({ queryKey: ["todos"] });
  void queryClient.invalidateQueries({ queryKey: ["todoDetail"] });
};

/**
 * 할 일 수정이 끝났을 때 부른다. 다른 저장이 남아 있을 때 다시 읽으면 아직 저장되지 않은 항목이 옛 상태로
 * 돌아와 보이므로, 마지막 저장이 끝났을 때만 읽는다(이때 자신도 1로 세어진다).
 */
export const refetchAfterLastSave = (queryClient: QueryClient): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) <= 1) invalidateTodos(queryClient);
};

/** 추가·삭제·날짜 변경처럼 대기열 밖의 변경이 끝났을 때 부른다. 남은 저장이 있으면 그 저장이 대신 다시 읽는다. */
export const refetchUnlessSaving = (queryClient: QueryClient): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) === 0) invalidateTodos(queryClient);
};

export const snapshotById = (todos: Todo[], ids: ReadonlySet<string>): Map<string, Todo> =>
  new Map(todos.filter((t) => ids.has(t.id)).map((t) => [t.id, t]));

/** 실패한 저장이 바꾼 항목만 되돌린다. 목록 전체를 되돌리면 그 사이 누른 다른 할 일까지 풀린다. */
export const revertTodos = (queryClient: QueryClient, before: Map<string, Todo> | undefined): void => {
  if (!before) return;
  queryClient.setQueryData<Todo[]>(["todos"], (todos) => todos?.map((t) => before.get(t.id) ?? t));
};
