import type { QueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";

/** 할 일 수정·실행 취소 mutation이 함께 쓰는 키. 진행 중인 저장이 남았는지 셀 때 쓴다. */
export const UPDATE_TODO_KEY = ["updateTodo"];

/**
 * 앞 저장을 보낸 뒤 끝나기를 기다리는 최대 시간. 연결이 끊기면 Firestore 저장은 오류 없이 계속 대기할 수 있다.
 * 보낸 저장은 Firestore가 부른 순서대로 처리하므로, 이 시간이 지나면 다음 저장을 보내도 앞지르지 않는다.
 */
export const SAVE_WAIT_MS = 10_000;

/** 저장 함수. 서버를 읽은 뒤 쓰기를 Firestore에 넘긴 시점에 onSent를 부른다. */
type Save<T> = (onSent: () => void) => Promise<T>;

interface SaveQueue {
  /** 아직 끝나지 않은 저장. 키는 가족(상위와 그 하위)의 상위 id, 값은 그 가족의 마지막 저장. */
  pending: Map<string, { sent: Promise<void>; settled: Promise<void> }>;
  /** 저장이 목록 읽기와 겹쳤는지 알아내는 기록. 가족과 저장 범위마다 남은 개수와 마지막으로 끝난 순번을 적는다. */
  history: Map<string, { remaining: number; settledAt: number }>;
  settledCount: number;
}

const queues = new WeakMap<QueryClient, SaveQueue>();

const queueOf = (queryClient: QueryClient): SaveQueue => {
  const queue = queues.get(queryClient) ?? { pending: new Map(), history: new Map(), settledCount: 0 };
  queues.set(queryClient, queue);
  return queue;
};

const waitAtMost = (promise: Promise<void>, ms: number): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/** 저장이 남은 채 탭을 닫으면 브라우저가 한 번 물어보게 한다(iOS Safari는 지원하지 않는다). */
const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();

/** 저장하는 범위. 체크처럼 상태만 바꾸는 저장(status)과 수정 창처럼 내용 전체를 쓰는 저장(all). */
export type SaveScope = "status" | "all";

const historyOf = (queue: SaveQueue, family: string, scope: SaveScope) => {
  const key = `${scope}:${family}`;
  const record = queue.history.get(key) ?? { remaining: 0, settledAt: 0 };
  queue.history.set(key, record);
  return record;
};

export const familyId = (todo: Pick<Todo, "id" | "parentId">): string => todo.parentId ?? todo.id;

/**
 * 같은 가족(상위와 그 하위)의 저장만 누른 순서대로 하나씩 실행한다(화면 반영은 바로 된다). editTodo는 서버를
 * 읽은 뒤 쓰고 읽는 횟수도 경우마다 달라서, 동시에 보내면 완료 직후 누른 "실행 취소"가 먼저 저장되고 완료가
 * 덮을 수 있다. 서로 영향이 없는 할 일은 기다리지 않는다 — 여러 개를 체크하고 바로 닫아도 잃지 않게.
 * 앞 저장이 아직 서버를 읽는 중이면 시간이 지나도 보내지 않는다. 먼저 보내면 앞 저장이 나중에 덮는다.
 * TanStack Query의 scope는 탭이 가려지면 대기 중인 저장을 멈추므로 쓰지 않는다.
 */
export const enqueueSave = <T>(
  queryClient: QueryClient,
  family: string,
  save: Save<T>,
  scope: SaveScope = "status",
): Promise<T> => {
  const queue = queueOf(queryClient);
  const record = historyOf(queue, family, scope);
  record.remaining += 1;
  const previous = queue.pending.get(family);
  let markSent!: () => void;
  const sent = new Promise<void>((resolve) => (markSent = resolve));
  const run = previous
    ? Promise.race([previous.settled, previous.sent.then(() => waitAtMost(previous.settled, SAVE_WAIT_MS))]).then(
        () => save(markSent),
      )
    : save(markSent);

  const finish = () => {
    queue.settledCount += 1;
    record.remaining -= 1;
    record.settledAt = queue.settledCount;
    if (queue.pending.get(family) === entry) queue.pending.delete(family);
    if (queue.pending.size === 0) window.removeEventListener("beforeunload", warnBeforeUnload);
  };
  // 앞 저장이 실패해도 다음 저장은 진행한다.
  const entry = { sent, settled: run.then(finish, finish) };
  if (queue.pending.size === 0) window.addEventListener("beforeunload", warnBeforeUnload);
  queue.pending.set(family, entry);
  // 부른 쪽이 이어서 다시 읽을 때 "끝난 저장"으로 보이도록, 정리한 뒤에 결과를 돌려준다.
  return entry.settled.then(() => run);
};

/** 서버에서 읽은 할 일에, 아직 저장되지 않은 화면의 변경을 얹는다. */
type KeepUnsaved = (fromServer: Todo, shown: Todo | undefined) => Todo;

/**
 * 서버에서 읽되, 읽는 동안 저장 중이었던 변경은 화면 값을 지킨다. 응답에 저장 전 상태가 담겨 있을 수 있어
 * 그대로 쓰면 방금 체크한 할 일이 풀려 보인다. 상태만 저장 중이면 상태만 지킨다 — 그 사이 옮긴 날짜나 캘린더
 * 연동 정보는 서버 값이 맞다. 마지막 저장이 끝나면 refetchAfterLastSave가 다시 읽는다.
 */
export const readKeepingUnsaved = async <T>(
  queryClient: QueryClient,
  read: () => Promise<T>,
  merge: (fromServer: T, keep: KeepUnsaved) => T,
): Promise<T> => {
  const queue = queueOf(queryClient);
  const startedAt = queue.settledCount;
  const fromServer = await read();
  const isUnsaved = (todo: Todo, scope: SaveScope) => {
    const record = queue.history.get(`${scope}:${familyId(todo)}`);
    return !!record && (record.remaining > 0 || record.settledAt > startedAt);
  };
  return merge(fromServer, (todo, shown) => {
    if (!shown) return todo;
    if (isUnsaved(todo, "all")) return shown;
    return isUnsaved(todo, "status") ? { ...todo, status: shown.status, doneAt: shown.doneAt } : todo;
  });
};

const invalidateTodos = async (queryClient: QueryClient): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["todos"] }),
    queryClient.invalidateQueries({ queryKey: ["todoDetail"] }),
  ]);
};

/**
 * 할 일 수정이 끝났을 때 부른다. 여러 개를 이어서 체크할 때마다 목록 전체를 읽지 않도록,
 * 마지막 저장이 끝났을 때만 읽는다(이때 자신도 1로 세어진다).
 */
export const refetchAfterLastSave = (queryClient: QueryClient): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) <= 1) void invalidateTodos(queryClient);
};

/**
 * 추가·삭제·날짜 변경처럼 대기열 밖의 변경이 끝났을 때 부른다. 저장 중인 할 일이 있어도 바로 읽는다 —
 * 그 할 일의 화면 값은 쿼리 함수(readKeepingUnsaved)가 지킨다.
 */
export const refetchTodos = (queryClient: QueryClient): Promise<void> => invalidateTodos(queryClient);

export const snapshotById = (todos: Todo[], ids: ReadonlySet<string>): Map<string, Todo> =>
  new Map(todos.filter((t) => ids.has(t.id)).map((t) => [t.id, t]));

/** 실패한 저장이 바꾼 항목만 되돌린다. 목록 전체를 되돌리면 그 사이 누른 다른 할 일까지 풀린다. */
export const revertTodos = (queryClient: QueryClient, before: Map<string, Todo> | undefined): void => {
  if (!before) return;
  queryClient.setQueryData<Todo[]>(["todos"], (todos) => todos?.map((t) => before.get(t.id) ?? t));
};
