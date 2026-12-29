import { renderHook, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { ReactNode } from "react";
import type { Todo } from "@tododo/core";

type Write = { id: string; dueAt: string | null; startAt: string | null; updatedAt: string };
const mockWrites: Write[] = [];
const mockCommit = jest.fn<() => Promise<void>>();
jest.mock("firebase/firestore", () => ({
  doc: (_db: unknown, _col: string, id: string) => id,
  writeBatch: () => ({
    update: (id: string, fields: object) => mockWrites.push({ id, ...fields } as Write),
    commit: () => mockCommit(),
  }),
}));
jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../auth/useAuthState", () => ({ useAuthState: () => ({ user: { uid: "u1" } }) }));
const mockReportError = jest.fn();
jest.mock("../../shared/lib/sentry", () => ({ reportError: (e: unknown) => mockReportError(e) }));

import { NOTICE_DURATION_MS, useMoveTodosToToday } from "../useMoveTodosToToday";

const KEY = ["todos", "u1"];
const OLD_DUE = new Date(2026, 5, 10, 9, 30).toISOString();
const NEW_DUE = new Date(2026, 5, 15, 9, 30).toISOString();
const make = (id: string, overrides: Partial<Todo> = {}): Todo => ({
  id, userId: "u1", title: id, status: "todo", priority: "medium",
  startAt: null, dueAt: OLD_DUE, doneAt: null, parentId: null, order: 0,
  createdAt: OLD_DUE, updatedAt: OLD_DUE, ...overrides,
});

describe("useMoveTodosToToday", () => {
  let client: QueryClient;
  let invalidate: ReturnType<typeof jest.spyOn>;

  const setup = async (todos: Todo[]) => {
    client.setQueryData(KEY, todos);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return (await renderHook(() => useMoveTodosToToday(), { wrapper })).result;
  };
  // 옮긴 뒤 서버에서 새로 받아온 상태를 흉내 낸다.
  const cacheMoved = (...todos: Todo[]) =>
    client.setQueryData(KEY, todos.map((t) => ({ ...t, dueAt: t.dueAt === OLD_DUE ? NEW_DUE : t.dueAt })));

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0));
    jest.clearAllMocks();
    mockWrites.length = 0;
    mockCommit.mockResolvedValue(undefined);
    client = new QueryClient();
    invalidate = jest.spyOn(client, "invalidateQueries");
  });
  afterEach(() => {
    client.clear();
    jest.useRealTimers();
  });

  it("한 번에 쓰고, 목록을 새로 받고, 안내를 띄운다", async () => {
    const todos = [make("a"), make("b")];
    const result = await setup(todos);
    await act(async () => result.current.move(todos));
    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(mockWrites).toEqual(
      ["a", "b"].map((id) => ({ id, dueAt: NEW_DUE, startAt: null, updatedAt: new Date().toISOString() })),
    );
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });
    expect(result.current.notice).toMatchObject({ message: "2개를 오늘로 옮겼어요", isError: false });
  });

  it("안내는 6초 뒤 사라진다", async () => {
    const result = await setup([make("a")]);
    await act(async () => result.current.move([make("a")]));
    await act(async () => { jest.advanceTimersByTime(NOTICE_DURATION_MS - 1); });
    expect(result.current.notice).not.toBeNull();
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(result.current.notice).toBeNull();
  });

  it("실행 취소는 원래 날짜로 되돌린다", async () => {
    const result = await setup([make("a")]);
    await act(async () => result.current.move([make("a")]));
    cacheMoved(make("a"));
    await act(async () => { result.current.notice?.onUndo?.(); });
    expect(mockWrites[1]).toMatchObject({ id: "a", dueAt: OLD_DUE, startAt: null });
    expect(result.current.notice).toBeNull();
  });

  it("그 사이 끝낸·지운·날짜를 고친 항목은 되돌리지 않는다", async () => {
    const todos = ["done", "deleted", "edited", "keep"].map((id) => make(id));
    const result = await setup(todos);
    await act(async () => result.current.move(todos));
    mockWrites.length = 0;
    cacheMoved(
      make("done", { status: "done" }),
      make("edited", { dueAt: new Date(2026, 5, 20, 9, 30).toISOString() }),
      make("keep"),
    );
    await act(async () => { result.current.notice?.onUndo?.(); });
    expect(mockWrites.map((w) => w.id)).toEqual(["keep"]);
  });

  it("쓰는 동안 다시 눌러도 한 번만 쓴다", async () => {
    let finish!: () => void;
    mockCommit.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const result = await setup([make("a")]);
    await act(async () => {
      void result.current.move([make("a")]);
      void result.current.move([make("a")]);
    });
    expect(result.current.isPending).toBe(true);
    await act(async () => finish());
    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(result.current.isPending).toBe(false);
  });

  it("실패하면 보고하고, 목록을 새로 받고, 실행 취소 없는 안내를 띄운다", async () => {
    const error = new Error("offline");
    mockCommit.mockRejectedValue(error);
    const result = await setup([make("a")]);
    await act(async () => result.current.move([make("a")]));
    expect(mockReportError).toHaveBeenCalledWith(error);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY });
    expect(result.current.notice).toMatchObject({ isError: true });
    expect(result.current.notice?.onUndo).toBeUndefined();
  });

  it("옮길 것이 없으면(반복 회차) 아무것도 하지 않는다", async () => {
    const result = await setup([]);
    await act(async () => result.current.move([make("a", { recurrenceId: "r" })]));
    expect(mockCommit).not.toHaveBeenCalled();
    expect(result.current.notice).toBeNull();
  });
});
