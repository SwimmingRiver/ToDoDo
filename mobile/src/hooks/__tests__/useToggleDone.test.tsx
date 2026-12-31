import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { ReactNode } from "react";
import type { Todo, TodoWrite } from "@tododo/core";

type Action = { label: string; onPress: () => void };
const mockShowToast = jest.fn<(title: string, description?: string, action?: Action) => void>();
jest.mock("../../shared/ui/toast/ToastProvider", () => ({ useToast: () => ({ show: mockShowToast }) }));
jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../auth/useAuthState", () => ({ useAuthState: () => ({ user: { uid: "u1" }, loading: false }) }));
const mockUpdate = jest.fn<(...args: unknown[]) => Promise<void>>();
const mockWrite = jest.fn<(db: unknown, writes: TodoWrite[]) => Promise<void>>();
jest.mock("@tododo/core", () => ({
  ...(jest.requireActual("@tododo/core") as object),
  updateTodo: (...args: unknown[]) => mockUpdate(...args),
  writeTodoUpdates: (db: unknown, writes: TodoWrite[]) => mockWrite(db, writes),
}));

import { TAP_GUARD_MS, useToggleDone } from "../useToggleDone";

const row = (id: string, overrides: Partial<Todo> = {}): Todo =>
  ({ id, title: `할 일 ${id}`, parentId: null, status: "todo", doneAt: null, updatedAt: "old", ...overrides }) as Todo;

describe("useToggleDone", () => {
  let client: QueryClient;
  let now: number;
  let nowSpy: jest.SpiedFunction<typeof Date.now>;
  let warnSpy: jest.SpiedFunction<typeof console.warn>;

  const setup = async (rows: Todo[]) => {
    client.setQueryData(["todos", "u1"], rows);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = await renderHook(() => useToggleDone(), { wrapper });
    const read = () => client.getQueryData<Todo[]>(["todos", "u1"])!;
    const toggle = (id: string) => act(async () => result.current(read().find((todo) => todo.id === id)!));
    return { read, toggle };
  };
  const pressUndo = () => act(async () => mockShowToast.mock.lastCall![2]!.onPress());

  beforeEach(() => {
    jest.clearAllMocks();
    mockUpdate.mockResolvedValue(undefined);
    mockWrite.mockResolvedValue(undefined);
    client = new QueryClient({ defaultOptions: { mutations: { retry: false, gcTime: 0 } } });
    now = 1_000_000;
    nowSpy = jest.spyOn(Date, "now").mockImplementation(() => now);
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    client.clear();
    nowSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("완료하면 실행 취소가 있는 안내를 띄운다", async () => {
    const { read, toggle } = await setup([row("a")]);
    await toggle("a");
    expect(read()[0].status).toBe("done");
    expect(mockShowToast).toHaveBeenCalledWith('"할 일 a" 할 일을 완료했어요', undefined, {
      label: "실행 취소",
      onPress: expect.any(Function),
    });
  });

  it("함께 완료된 하위 개수나 상위를 알려 준다", async () => {
    const { toggle } = await setup([
      row("p", { status: "doing" }),
      row("c1", { parentId: "p" }),
      row("c2", { parentId: "p", status: "done", doneAt: "earlier" }),
    ]);
    await toggle("p");
    expect(mockShowToast.mock.lastCall![1]).toBe("하위 할 일 1개도 함께 완료했어요");
  });

  it("마지막 하위를 끝내 상위까지 완료되면 알려 준다", async () => {
    const { toggle } = await setup([row("p"), row("c", { parentId: "p" })]);
    await toggle("c");
    expect(mockShowToast.mock.lastCall![1]).toBe("상위 할 일도 함께 완료했어요");
  });

  it("실행 취소를 누르면 화면과 저장 모두 누르기 전 상태로 되돌린다", async () => {
    const before = [row("p", { status: "doing" }), row("c", { parentId: "p" })];
    const { read, toggle } = await setup(before);
    await toggle("p");
    await pressUndo();
    expect(read()).toEqual(before);
    expect(mockWrite).toHaveBeenCalledWith({}, [
      { id: "p", updates: { status: "doing", doneAt: null } },
      { id: "c", updates: { status: "todo", doneAt: null } },
    ]);
  });

  it("되돌리기에 실패하면 완료 상태로 두고 알려 준다", async () => {
    const { read, toggle } = await setup([row("a")]);
    await toggle("a");
    mockWrite.mockRejectedValueOnce(new Error("permission-denied"));
    await pressUndo();
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenLastCalledWith("되돌리지 못했어요", "잠시 후 다시 시도해주세요"),
    );
    expect(read()[0].status).toBe("done");
  });

  it("그 사이 지운 할 일은 되돌리지 않는다", async () => {
    const { toggle } = await setup([row("a")]);
    await toggle("a");
    client.setQueryData(["todos", "u1"], []);
    await pressUndo();
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it("완료 직후의 누름은 무시하고(올라온 다음 할 일까지 끝내지 않게), 잠시 뒤에는 받는다", async () => {
    const { read, toggle } = await setup([row("a"), row("b")]);
    await toggle("a");
    now += TAP_GUARD_MS - 1;
    await toggle("b");
    expect(read()[1].status).toBe("todo");
    now += 1;
    await toggle("b");
    expect(read()[1].status).toBe("done");
  });

  it("완료한 할 일을 누르면 시작 전으로 바꾸고 안내는 띄우지 않는다", async () => {
    const { read, toggle } = await setup([row("a", { status: "done", doneAt: "earlier" })]);
    await toggle("a");
    expect(read()[0]).toMatchObject({ status: "todo", doneAt: null });
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("긴 제목은 줄여서 보여 준다", async () => {
    const { toggle } = await setup([row("a", { title: "가".repeat(40) })]);
    await toggle("a");
    expect(mockShowToast.mock.lastCall![0]).toBe(`"${"가".repeat(20)}…" 할 일을 완료했어요`);
  });
});
