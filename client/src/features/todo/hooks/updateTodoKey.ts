import type { QueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";

/** 할 일 수정·실행 취소 mutation이 함께 쓰는 키. 진행 중인 저장이 있는지 볼 때 쓴다. */
export const UPDATE_TODO_KEY = ["updateTodo"];

/**
 * 앞 저장을 보낸 뒤 끝나기를 기다리는 최대 시간. 연결이 끊기면 Firestore 저장은 오류 없이 계속 대기할 수 있다.
 * 보낸 저장은 Firestore가 부른 순서대로 처리하므로, 이 시간이 지나면 다음 저장을 보내도 앞지르지 않는다.
 */
export const SAVE_WAIT_MS = 10_000;

/** 저장 함수. 서버를 읽은 뒤 쓰기를 Firestore에 넘긴 시점에 onSent를 부른다. */
type Save<T> = (onSent: () => void) => Promise<T>;

/** 저장하는 범위. 체크처럼 상태만 바꾸는 저장(status)과 수정 창처럼 내용 전체를 쓰는 저장(all). */
export type SaveScope = "status" | "all";

interface SaveQueue {
  /** 가족(상위와 그 하위)별로 마지막에 보낸 저장. 다음 저장이 차례를 기다릴 때 쓴다. */
  last: Map<string, { sent: Promise<void>; settled: Promise<void> }>;
  /** 화면에는 반영했지만 아직 저장이 끝나지 않은 변경. 오프라인이라 시작도 못 한 것까지 들어 있다. */
  unsaved: Set<{ key: string }>;
  /** 가족과 저장 범위마다 마지막 저장이 몇 번째로 끝났는지. 읽는 도중 끝난 저장을 알아내는 데 쓴다. */
  settledAt: Map<string, number>;
  settledCount: number;
  warnBeforeUnload: (event: BeforeUnloadEvent) => void;
}

const queues = new WeakMap<QueryClient, SaveQueue>();

const queueOf = (queryClient: QueryClient): SaveQueue => {
  const existing = queues.get(queryClient);
  if (existing) return existing;
  const queue: SaveQueue = {
    last: new Map(),
    unsaved: new Set(),
    settledAt: new Map(),
    settledCount: 0,
    // 저장이 남은 채 탭을 닫으면 브라우저가 한 번 물어보게 한다(iOS Safari는 지원하지 않는다).
    warnBeforeUnload: (event) => {
      if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) > 0) event.preventDefault();
    },
  };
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

const saveKey = (family: string, scope: SaveScope) => `${scope}:${family}`;

export const familyId = (todo: Pick<Todo, "id" | "parentId">): string => todo.parentId ?? todo.id;

/**
 * 로그아웃이 지운(queryClient.clear) 저장은 onSettled가 오지 않아 기록이 남는다. 그대로 두면 다시 로그인한 뒤에도
 * 그 할 일을 계속 저장 중으로 보고 다른 기기의 변경을 무시하므로, 진행 중인 저장이 없으면 버린다.
 * @param own 지금 막 시작해 아직 기록하지 않은 저장 개수
 */
const dropAbandoned = (queryClient: QueryClient, queue: SaveQueue, own: 0 | 1): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) === own) queue.unsaved.clear();
};

/**
 * 화면에 먼저 반영한 변경을 "저장 중"으로 적는다. onMutate에서 부르고, 돌려받은 함수를 onSettled에서 부른다.
 * 오프라인에서는 mutationFn이 시작되지 않으므로 저장할 때가 아니라 누른 순간에 적어야 탭을 닫기 전에 물어볼 수 있다.
 * 여러 개를 이어서 체크할 때마다 목록 전체를 읽지 않도록, 마지막 저장이 끝났을 때만 다시 읽는다. 남은 개수를
 * isMutating으로 세면 안 된다 — onSettled가 끝난 뒤에야 줄어서, 두 저장이 함께 끝나면 둘 다 건너뛴다.
 */
export const trackSave = (queryClient: QueryClient, family: string, scope: SaveScope = "status"): (() => void) => {
  const queue = queueOf(queryClient);
  dropAbandoned(queryClient, queue, 1);
  const entry = { key: saveKey(family, scope) };
  queue.unsaved.add(entry);
  window.addEventListener("beforeunload", queue.warnBeforeUnload);

  return () => {
    queue.unsaved.delete(entry);
    queue.settledCount += 1;
    queue.settledAt.set(entry.key, queue.settledCount);
    if (queue.unsaved.size > 0) return;
    window.removeEventListener("beforeunload", queue.warnBeforeUnload);
    void refetchTodos(queryClient);
  };
};

/**
 * 같은 가족(상위와 그 하위)의 저장만 누른 순서대로 하나씩 실행한다(화면 반영은 바로 된다). editTodo는 서버를
 * 읽은 뒤 쓰고 읽는 횟수도 경우마다 달라서, 동시에 보내면 완료 직후 누른 "실행 취소"가 먼저 저장되고 완료가
 * 덮을 수 있다. 서로 영향이 없는 할 일은 기다리지 않는다 — 여러 개를 체크하고 바로 닫아도 잃지 않게.
 * 앞 저장이 아직 서버를 읽는 중이면 시간이 지나도 보내지 않는다. 먼저 보내면 앞 저장이 나중에 덮는다.
 * TanStack Query의 scope는 탭이 가려지면 대기 중인 저장을 멈추므로 쓰지 않는다.
 */
export const enqueueSave = <T>(queryClient: QueryClient, family: string, save: Save<T>): Promise<T> => {
  const queue = queueOf(queryClient);
  const previous = queue.last.get(family);
  let markSent!: () => void;
  const sent = new Promise<void>((resolve) => (markSent = resolve));
  const run = previous
    ? Promise.race([previous.settled, previous.sent.then(() => waitAtMost(previous.settled, SAVE_WAIT_MS))]).then(
        () => save(markSent),
      )
    : save(markSent);

  const finish = () => {
    if (queue.last.get(family) === entry) queue.last.delete(family);
  };
  // 앞 저장이 실패해도 다음 저장은 진행한다.
  const entry = { sent, settled: run.then(finish, finish) };
  queue.last.set(family, entry);
  return run;
};

/** 서버에서 읽은 할 일에, 아직 저장되지 않은 화면의 변경을 얹는다. */
type KeepUnsaved = (fromServer: Todo, shown: Todo | undefined) => Todo;

/**
 * 서버에서 읽되, 읽는 동안 저장 중이었던 변경은 화면 값을 지킨다. 응답에 저장 전 상태가 담겨 있을 수 있어
 * 그대로 쓰면 방금 체크한 할 일이 풀려 보인다. 상태만 저장 중이면 상태만 지킨다 — 그 사이 옮긴 날짜나 캘린더
 * 연동 정보는 서버 값이 맞다. 마지막 저장이 끝나면 trackSave가 다시 읽는다.
 */
export const readKeepingUnsaved = async <T>(
  queryClient: QueryClient,
  read: () => Promise<T>,
  merge: (fromServer: T, keep: KeepUnsaved) => T,
): Promise<T> => {
  const queue = queueOf(queryClient);
  dropAbandoned(queryClient, queue, 0);
  const startedAt = queue.settledCount;
  const fromServer = await read();
  const isUnsaved = (todo: Todo, scope: SaveScope) => {
    const key = saveKey(familyId(todo), scope);
    return [...queue.unsaved].some((entry) => entry.key === key) || (queue.settledAt.get(key) ?? 0) > startedAt;
  };
  return merge(fromServer, (todo, shown) => {
    if (!shown) return todo;
    if (isUnsaved(todo, "all")) return shown;
    return isUnsaved(todo, "status") ? { ...todo, status: shown.status, doneAt: shown.doneAt } : todo;
  });
};

/**
 * 추가·삭제·날짜 변경처럼 대기열 밖의 변경이 끝났을 때 부른다. 저장 중인 할 일이 있어도 바로 읽는다 —
 * 그 할 일의 화면 값은 쿼리 함수(readKeepingUnsaved)가 지킨다.
 */
export const refetchTodos = async (queryClient: QueryClient): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["todos"] }),
    queryClient.invalidateQueries({ queryKey: ["todoDetail"] }),
  ]);
};

export const snapshotById = (todos: Todo[], ids: ReadonlySet<string>): Map<string, Todo> =>
  new Map(todos.filter((t) => ids.has(t.id)).map((t) => [t.id, t]));

/**
 * 상세 화면은 목록과 다른 캐시를 본다. 함께 바뀐 상위·하위의 상태도 맞춰 두지 않으면, 상세에서 "저장"을 눌렀을 때
 * 옛 상태가 함께 저장돼 변경이 되돌아간다.
 */
export const syncDetailStatus = (queryClient: QueryClient, todos: Iterable<Todo>): void => {
  for (const { id, status, doneAt } of todos) {
    queryClient.setQueryData<Todo>(["todoDetail", id], (old) => old && { ...old, status, doneAt });
  }
};

/** 실패한 저장이 바꾼 항목만 되돌린다. 목록 전체를 되돌리면 그 사이 누른 다른 할 일까지 풀린다. */
export const revertTodos = (queryClient: QueryClient, before: Map<string, Todo> | undefined): void => {
  if (!before) return;
  queryClient.setQueryData<Todo[]>(["todos"], (todos) => todos?.map((t) => before.get(t.id) ?? t));
  syncDetailStatus(queryClient, before.values());
};
