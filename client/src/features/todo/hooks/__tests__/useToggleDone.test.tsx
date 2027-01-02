import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, focusManager } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import { CLICK_GUARD_MS, useToggleDone } from "../useToggleDone";
import type { Todo } from "../../types";

const editTodo = vi.fn();
const writeTodoStatuses = vi.fn();
const getChildrenFromServer = vi.fn();
vi.mock("../../api", async () => ({
  calcParentStatus: (await import("@tododo/core/dist/api/todoApi.js")).calcParentStatus,
  editTodo: (...args: unknown[]) => editTodo(...args),
  writeTodoStatuses: (...args: unknown[]) => writeTodoStatuses(...args),
  getChildrenFromServer: (...args: unknown[]) => getChildrenFromServer(...args),
}));
vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));

const row = (id: string, overrides: Partial<Todo> = {}): Todo =>
  ({ id, title: `할 일 ${id}`, parentId: null, status: "todo", doneAt: null, updatedAt: "old", ...overrides }) as Todo;

describe("useToggleDone", () => {
  let client: QueryClient;

  const setup = (rows: Todo[], options?: { childRowsStay: boolean }) => {
    client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    client.setQueryData(["todos"], rows);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    );
    const { result } = renderHook(() => useToggleDone(options), { wrapper });
    const read = () => client.getQueryData<Todo[]>(["todos"])!;
    const toggle = (id: string) =>
      act(async () => result.current.toggleDone(read().find((t) => t.id === id)!));
    const statuses = () => read().map((t) => t.status);
    return { result, read, toggle, statuses };
  };
  const clickUndo = () =>
    act(async () => void fireEvent.click(screen.getAllByRole("button", { name: "실행 취소" }).at(-1)!));
  const tick = (ms: number) => vi.setSystemTime(Date.now() + ms);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    editTodo.mockReset().mockResolvedValue(undefined);
    writeTodoStatuses.mockReset().mockResolvedValue(undefined);
    getChildrenFromServer.mockReset().mockResolvedValue([]);
  });
  afterEach(() => vi.useRealTimers());

  it("완료하면 실행 취소가 있는 토스트를 띄운다", async () => {
    const { toggle, statuses } = setup([row("a")]);
    await toggle("a");
    expect(statuses()).toEqual(["done"]);
    expect(screen.getByText('"할 일 a" 할 일을 완료했어요')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "실행 취소" })).toBeInTheDocument();
  });

  it("함께 완료된 하위 개수나 상위를 알려 준다", async () => {
    const { toggle } = setup([
      row("p", { status: "doing" }),
      row("c1", { parentId: "p" }),
      row("c2", { parentId: "p", status: "done", doneAt: "earlier" }),
      row("q"),
      row("d", { parentId: "q" }),
    ]);
    await toggle("p");
    expect(screen.getByText("하위 할 일 1개도 함께 완료했어요")).toBeInTheDocument();
    tick(CLICK_GUARD_MS);
    await toggle("d");
    expect(screen.getByText("상위 할 일도 함께 완료했어요")).toBeInTheDocument();
  });

  it("실행 취소를 누르면 화면과 저장 모두 누르기 전 상태로 되돌린다", async () => {
    const before = [row("p", { status: "doing" }), row("c", { parentId: "p" })];
    const { read, toggle } = setup(before);
    await toggle("p");
    await clickUndo();
    expect(read()).toEqual(before);
    expect(writeTodoStatuses.mock.calls[0][0]).toEqual([
      { id: "p", updates: { status: "doing", doneAt: null } },
      { id: "c", updates: { status: "todo", doneAt: null } },
    ]);
  });

  it("앞서 체크한 형제의 저장이 실패했으면, 실행 취소한 하위의 상위는 서버의 형제로 다시 계산한다", async () => {
    let fail!: (error: Error) => void;
    editTodo.mockReturnValueOnce(new Promise<void>((_, reject) => (fail = reject)));
    const rows = [row("p"), row("c1", { parentId: "p" }), row("c2", { parentId: "p" })];
    const { toggle } = setup(rows, { childRowsStay: true });
    await toggle("c1");
    await toggle("c2");
    await clickUndo();
    getChildrenFromServer.mockResolvedValue([rows[1], { ...rows[2], status: "done" }]);
    await act(async () => fail(new Error("permission-denied")));
    await waitFor(() => expect(writeTodoStatuses).toHaveBeenCalledTimes(1));
    expect(getChildrenFromServer).toHaveBeenCalledWith("p");
    // 화면 목록만 보면 c1이 완료라 상위가 "진행 중"으로 저장된다.
    expect(writeTodoStatuses.mock.calls[0][0]).toEqual([
      { id: "c2", updates: { status: "todo", doneAt: null } },
      { id: "p", updates: { status: "todo", doneAt: null } },
    ]);
  });

  it("완료 저장이 끝나기 전에 실행 취소하면 화면은 바로, 저장은 완료 뒤에 한다", async () => {
    let finish!: () => void;
    editTodo.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    const { toggle, statuses } = setup([row("a")]);
    await toggle("a");
    await clickUndo();
    expect(statuses()).toEqual(["todo"]);
    expect(writeTodoStatuses).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(writeTodoStatuses).toHaveBeenCalledTimes(1));
    expect(statuses()).toEqual(["todo"]);
  });

  it("누르고 바로 앱을 나가 탭이 가려져도 대기 중인 저장을 이어간다", async () => {
    let finish!: () => void;
    editTodo.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    const { toggle } = setup([row("a")]);
    await toggle("a");
    await clickUndo();
    focusManager.setFocused(false);
    try {
      await act(async () => finish());
      await waitFor(() => expect(writeTodoStatuses).toHaveBeenCalledTimes(1));
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it("앞선 저장이 실패해도 그 뒤에 체크한 할 일은 풀리지 않고 실행 취소할 수 있다", async () => {
    let fail!: (error: Error) => void;
    editTodo.mockReturnValueOnce(new Promise<void>((_, reject) => (fail = reject)));
    const rows = [row("p"), ...["c1", "c2", "c3"].map((id) => row(id, { parentId: "p" }))];
    const { toggle, statuses } = setup(rows, { childRowsStay: true });
    await toggle("c1");
    await toggle("c2");
    // c2 저장은 끝나지 않은 채로 둔다.
    editTodo.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => fail(new Error("offline")));
    await screen.findByText("변경 실패");
    expect(statuses().slice(1)).toEqual(["todo", "done", "todo"]);
    await clickUndo();
    expect(statuses().slice(1)).toEqual(["todo", "todo", "todo"]);
  });

  it("되돌리기에 실패하면 완료 상태로 두고 알려 준다", async () => {
    const { toggle, statuses } = setup([row("a")]);
    await toggle("a");
    writeTodoStatuses.mockRejectedValueOnce(new Error("permission-denied"));
    await clickUndo();
    expect(await screen.findByText("되돌리지 못했어요")).toBeInTheDocument();
    expect(statuses()).toEqual(["done"]);
  });

  it("완료 저장에 실패하면 되돌리고, 완료 토스트 대신 실패를 알린다", async () => {
    editTodo.mockRejectedValueOnce(new Error("offline"));
    const { toggle, statuses } = setup([row("a")]);
    await toggle("a");
    expect(await screen.findByText("변경 실패")).toBeInTheDocument();
    expect(statuses()).toEqual(["todo"]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "실행 취소" })).not.toBeInTheDocument());
  });

  it("그 사이 지운 할 일은 되돌리지 않는다", async () => {
    const { toggle } = setup([row("a")]);
    await toggle("a");
    client.setQueryData(["todos"], []);
    await clickUndo();
    expect(writeTodoStatuses).not.toHaveBeenCalled();
    expect(screen.getByText("그 사이 바뀐 할 일이라 되돌리지 않았어요")).toBeInTheDocument();
  });

  it("완료 직후의 클릭은 무시하고(올라온 다음 할 일까지 끝내지 않게), 잠시 뒤에는 받는다", async () => {
    const { toggle, statuses } = setup([row("a"), row("b")]);
    await toggle("a");
    await toggle("b");
    expect(statuses()).toEqual(["done", "todo"]);
    tick(CLICK_GUARD_MS);
    await toggle("b");
    expect(statuses()).toEqual(["done", "done"]);
  });

  it("하위 행이 제자리에 있는 화면에서는 빠르게 이어서 체크할 수 있고, 저장이 다 끝난 뒤에만 다시 읽는다", async () => {
    const finish: Array<() => void> = [];
    editTodo.mockImplementation(() => new Promise<void>((resolve) => finish.push(resolve)));
    const rows = [row("p"), ...["c1", "c2", "c3"].map((id) => row(id, { parentId: "p" }))];
    const { toggle, statuses } = setup(rows, { childRowsStay: true });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await toggle("c1");
    await toggle("c2");
    expect(statuses()).toEqual(["doing", "done", "done", "todo"]);
    // 같은 행을 연달아 누른 것은 실수로 본다(완료가 바로 풀리지 않게).
    await toggle("c2");
    expect(statuses()[2]).toBe("done");

    await act(async () => finish[0]());
    await waitFor(() => expect(finish).toHaveLength(2));
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => finish[1]());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["todos"] }));
  });

  it("완료를 푼 직후의 클릭도 무시한다(올라온 다음 완료 할 일까지 풀지 않게)", async () => {
    const done = { status: "done" as const, doneAt: "earlier" };
    const { toggle, statuses } = setup([row("a", done), row("b", done)]);
    await toggle("a");
    await toggle("b");
    await toggle("a");
    expect(statuses()).toEqual(["todo", "done"]);
  });

  it("완료한 하위를 두 번 눌러도 한 번만 풀린다", async () => {
    const { toggle, statuses } = setup(
      [row("p", { status: "doing" }), row("c", { parentId: "p", status: "done", doneAt: "earlier" })],
      { childRowsStay: true },
    );
    await toggle("c");
    await toggle("c");
    expect(statuses()).toEqual(["todo", "todo"]);
    expect(editTodo).toHaveBeenCalledTimes(1);
  });

  it("상태만 저장해, 그 사이 바뀐 날짜를 옛 값으로 덮지 않는다", async () => {
    const { toggle } = setup([row("a")]);
    await toggle("a");
    expect(editTodo.mock.calls[0][2]).toMatchObject({ statusOnly: true });
  });

  it("서로 다른 할 일의 저장은 앞 저장을 기다리지 않는다", async () => {
    editTodo.mockReturnValue(new Promise(() => {}));
    const { toggle } = setup([row("a"), row("b")]);
    await toggle("a");
    tick(CLICK_GUARD_MS);
    await toggle("b");
    expect(editTodo).toHaveBeenCalledTimes(2);
  });

  it("완료한 것을 누르면 시작 전으로 바꾸고, 방금 띄운 완료 토스트를 닫는다", async () => {
    const { toggle, read } = setup([row("a")]);
    await toggle("a");
    tick(CLICK_GUARD_MS);
    await toggle("a");
    expect(read()[0]).toMatchObject({ status: "todo", doneAt: null });
    await waitFor(() => expect(screen.queryByText(/완료했어요/)).not.toBeInTheDocument());
  });

  it("토스트가 떠도 toggleDone 참조가 유지된다(행 memo)", async () => {
    const { result, toggle } = setup([row("a")]);
    const before = result.current.toggleDone;
    await toggle("a");
    expect(result.current.toggleDone).toBe(before);
  });
});
