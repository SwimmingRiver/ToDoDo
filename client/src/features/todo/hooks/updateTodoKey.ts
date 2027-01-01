import type { QueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";

/** 할 일 수정·실행 취소 mutation이 함께 쓰는 키. 진행 중인 저장이 남았는지 셀 때 쓴다. */
export const UPDATE_TODO_KEY = ["updateTodo"];

/**
 * 앞 저장을 기다리는 최대 시간. 연결이 끊기면 Firestore 저장은 오류 없이 계속 대기할 수 있어서, 이 시간이
 * 지나면 다음 저장을 보낸다. Firestore가 저장을 부른 순서대로 처리하므로 앞 저장을 앞지르지 않는다.
 */
export const SAVE_WAIT_MS = 10_000;

/** 아직 끝나지 않은 저장. 키는 가족(상위와 그 하위)의 상위 id, 값은 그 가족의 마지막 저장. */
const savesByClient = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

const pendingSaves = (queryClient: QueryClient): Map<string, Promise<unknown>> => {
  const saves = savesByClient.get(queryClient) ?? new Map<string, Promise<unknown>>();
  savesByClient.set(queryClient, saves);
  return saves;
};

const waitAtMost = (promise: Promise<unknown>, ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void promise.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/** 저장이 남은 채 탭을 닫으면 브라우저가 한 번 물어보게 한다(iOS Safari는 지원하지 않는다). */
const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();

export const familyId = (todo: Pick<Todo, "id" | "parentId">): string => todo.parentId ?? todo.id;

/**
 * 같은 가족(상위와 그 하위)의 저장만 누른 순서대로 하나씩 실행한다(화면 반영은 바로 된다). editTodo는 서버를
 * 읽은 뒤 쓰고 읽는 횟수도 경우마다 달라서, 동시에 보내면 완료 직후 누른 "실행 취소"가 먼저 저장되고 완료가
 * 덮을 수 있다. 서로 영향이 없는 할 일은 기다리지 않는다 — 여러 개를 체크하고 바로 닫아도 잃지 않게.
 * TanStack Query의 scope는 탭이 가려지면 대기 중인 저장을 멈추므로 쓰지 않는다.
 */
export const enqueueSave = <T>(
  queryClient: QueryClient,
  family: string,
  save: () => Promise<T>,
): Promise<T> => {
  const saves = pendingSaves(queryClient);
  const previous = saves.get(family);
  const run = previous ? waitAtMost(previous, SAVE_WAIT_MS).then(save) : save();
  // 앞 저장이 실패해도 다음 저장은 진행한다.
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  if (saves.size === 0) window.addEventListener("beforeunload", warnBeforeUnload);
  saves.set(family, settled);
  void settled.then(() => {
    if (saves.get(family) === settled) saves.delete(family);
    if (saves.size === 0) window.removeEventListener("beforeunload", warnBeforeUnload);
  });
  return run;
};

/** 저장이 모두 끝날 때까지 기다린다. 기다리는 동안 새로 누른 저장도 포함하고, 최대 SAVE_WAIT_MS까지만. */
export const waitForSaves = async (queryClient: QueryClient): Promise<void> => {
  const saves = pendingSaves(queryClient);
  const deadline = Date.now() + SAVE_WAIT_MS;
  while (saves.size > 0 && Date.now() < deadline) {
    await waitAtMost(Promise.all(saves.values()), deadline - Date.now());
  }
};

const invalidateTodos = async (queryClient: QueryClient): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["todos"] }),
    queryClient.invalidateQueries({ queryKey: ["todoDetail"] }),
  ]);
};

/**
 * 할 일 수정이 끝났을 때 부른다. 다른 저장이 남아 있을 때 다시 읽으면 아직 저장되지 않은 항목이 옛 상태로
 * 돌아와 보이므로, 마지막 저장이 끝났을 때만 읽는다(이때 자신도 1로 세어진다).
 */
export const refetchAfterLastSave = (queryClient: QueryClient): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) <= 1) void invalidateTodos(queryClient);
};

/**
 * 추가·삭제·날짜 변경처럼 대기열 밖의 변경이 끝났을 때 부른다. ["todos"]를 직접 무효화하지 말고 이 함수를
 * 쓴다 — 저장 중에 다시 읽으면 방금 체크한 할 일이 풀려 보인다.
 */
export const refetchTodos = async (queryClient: QueryClient): Promise<void> => {
  if (pendingSaves(queryClient).size > 0) await waitForSaves(queryClient);
  await invalidateTodos(queryClient);
};

export const snapshotById = (todos: Todo[], ids: ReadonlySet<string>): Map<string, Todo> =>
  new Map(todos.filter((t) => ids.has(t.id)).map((t) => [t.id, t]));

/** 실패한 저장이 바꾼 항목만 되돌린다. 목록 전체를 되돌리면 그 사이 누른 다른 할 일까지 풀린다. */
export const revertTodos = (queryClient: QueryClient, before: Map<string, Todo> | undefined): void => {
  if (!before) return;
  queryClient.setQueryData<Todo[]>(["todos"], (todos) => todos?.map((t) => before.get(t.id) ?? t));
};
