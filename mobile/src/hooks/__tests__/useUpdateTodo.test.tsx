import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { ReactNode } from "react";
import { Alert } from "react-native";

jest.mock("../../firebase", () => ({ db: {} }));
jest.mock("../../auth/useAuthState", () => ({
  useAuthState: () => ({ user: { uid: "u1" }, loading: false }),
}));
jest.mock("@tododo/core", () => ({
  ...(jest.requireActual("@tododo/core") as object),
  updateTodo: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-notifications", () => ({
  scheduleNotificationAsync: jest.fn(),
}));

// queries.gcTime는 기본값(5분)을 유지한다 — 0으로 두면 setQueryData로 채운
// 캐시가 활성 옵저버(useQuery) 없이 즉시 가비지 컬렉트되어, mutate() 시점에
// getQueryData가 undefined를 반환하는 레이스가 생긴다(mutations.gcTime은
// mutate 자체와 무관해 0으로 둬도 안전). 대신 테스트가 끝나면 client.clear()로
// 그 5분 타이머를 직접 취소해, jest 프로세스가 타이머 때문에 안 끝나는 걸 막는다.
const testClients: QueryClient[] = [];
const createTestClient = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  testClients.push(client);
  return client;
};

describe("useUpdateTodo", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    testClients.forEach((client) => client.clear());
    testClients.length = 0;
  });

  it("캐시된 todos를 allTodos로 함께 넘겨서 updateTodo를 호출한다", async () => {
    const { updateTodo } = await import("@tododo/core");
    const { useUpdateTodo } = await import("../useUpdateTodo");

    const client = createTestClient();
    const cachedTodos = [
      { id: "root-1", parentId: null, status: "doing" },
      { id: "child-1", parentId: "root-1", status: "todo" },
    ];
    client.setQueryData(["todos", "u1"], cachedTodos);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useUpdateTodo(), { wrapper });

    result.current.mutate({
      id: "root-1",
      fields: { status: "done", doneAt: "2026-08-23T00:00:00.000Z" },
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(updateTodo).toHaveBeenCalledWith(
      {},
      "root-1",
      { status: "done", doneAt: "2026-08-23T00:00:00.000Z" },
      // 저장 전에 화면(캐시)을 먼저 바꾸므로 바뀐 뒤의 목록이 넘어간다.
      [
        { id: "root-1", parentId: null, status: "done", doneAt: "2026-08-23T00:00:00.000Z" },
        { id: "child-1", parentId: "root-1", status: "done", doneAt: expect.any(String) },
      ],
    );
  });

  it("캐시에 빈 배열이 저장되어 있으면(할 일 0개인 정상 상태) 그대로 진행한다", async () => {
    const { updateTodo } = await import("@tododo/core");
    const { useUpdateTodo } = await import("../useUpdateTodo");

    const client = createTestClient();
    client.setQueryData(["todos", "u1"], []);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useUpdateTodo(), { wrapper });

    result.current.mutate({ id: "root-1", fields: { status: "doing" } });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(updateTodo).toHaveBeenCalledWith({}, "root-1", { status: "doing" }, []);
  });

  it("todos 캐시가 아예 준비되지 않았으면(undefined) 조용히 넘어가지 않고 에러를 던진다", async () => {
    const { updateTodo } = await import("@tododo/core");
    const { useUpdateTodo } = await import("../useUpdateTodo");

    const client = createTestClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useUpdateTodo(), { wrapper });

    result.current.mutate({ id: "root-1", fields: { status: "doing" } });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(updateTodo).not.toHaveBeenCalled();
  });

  it("실패하면 reportError로 한 번 보고한다(호출부가 따로 보고하지 않아도 되게)", async () => {
    const { updateTodo } = await import("@tododo/core");
    const Sentry = jest.requireMock<{ captureException: jest.Mock }>("@sentry/react-native");
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const failure = new Error("permission-denied");
    (updateTodo as jest.Mock).mockImplementationOnce(() => Promise.reject(failure));
    const { useUpdateTodo } = await import("../useUpdateTodo");

    const client = createTestClient();
    client.setQueryData(["todos", "u1"], []);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useUpdateTodo(), { wrapper });

    result.current.mutate({ id: "root-1", fields: { status: "doing" } });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(failure, undefined);
    warnSpy.mockRestore();
  });

  it("does not schedule local notification", async () => {
    const Notifications = await import("expo-notifications");
    const { useUpdateTodo } = await import("../useUpdateTodo");

    const client = createTestClient();
    client.setQueryData(["todos", "u1"], []);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useUpdateTodo(), { wrapper });

    result.current.mutate({
      id: "root-1",
      fields: { dueAt: "2099-01-01T09:00:00.000Z" },
      title: "장보기",
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  describe("상태 변경 즉시 반영", () => {
    type Row = { id: string; parentId: string | null; status: string; doneAt: string | null; updatedAt: string };
    const row = (id: string, parentId: string | null = null, status = "todo"): Row => ({
      id, parentId, status, doneAt: null, updatedAt: "old",
    });
    const deferred = () => {
      let resolve!: () => void;
      let reject!: (e: Error) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    };
    const setup = async (rows: Row[]) => {
      const { updateTodo } = await import("@tododo/core");
      const { useUpdateTodo } = await import("../useUpdateTodo");
      const client = createTestClient();
      client.setQueryData(["todos", "u1"], rows);
      const invalidate = jest.spyOn(client, "invalidateQueries");
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      );
      const { result } = await renderHook(() => useUpdateTodo(), { wrapper });
      const read = () =>
        Object.fromEntries(client.getQueryData<Row[]>(["todos", "u1"])!.map((t) => [t.id, t]));
      return { save: updateTodo as unknown as jest.Mock<() => Promise<void>>, result, read, invalidate };
    };
    let alertSpy: jest.SpiedFunction<typeof Alert.alert>;
    let warnSpy: jest.SpiedFunction<typeof console.warn>;
    beforeEach(() => {
      alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    });
    afterEach(() => {
      alertSpy.mockRestore();
      warnSpy.mockRestore();
    });

    it("저장이 끝나기 전에 하위와 상위까지 바뀐다. updatedAt은 캘린더 동기화 기준이라 두지 않고 그대로다", async () => {
      const { save, result, read } = await setup([row("p"), row("c1", "p"), row("c2", "p")]);
      const pending = deferred();
      save.mockReturnValueOnce(pending.promise);

      await act(async () => {
        result.current.mutate({ id: "c1", fields: { status: "done", doneAt: "2026-08-23T00:00:00.000Z" } });
      });

      expect(read().c1).toMatchObject({ status: "done", updatedAt: "old" });
      expect(read().p).toMatchObject({ status: "doing", updatedAt: "old" });
      await act(async () => pending.resolve());
    });

    it("실패하면 되돌리고 알려 준다", async () => {
      const { save, result, read } = await setup([row("p"), row("c1", "p")]);
      save.mockReturnValueOnce(Promise.reject(new Error("permission-denied")));

      await act(async () => {
        result.current.mutate({ id: "p", fields: { status: "done", doneAt: "2026-08-23T00:00:00.000Z" } });
      });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(read().p).toEqual(row("p"));
      expect(read().c1).toEqual(row("c1", "p"));
      expect(alertSpy).toHaveBeenCalledWith("상태를 바꾸지 못했어요", "잠시 후 다시 시도해주세요");
    });

    it("연달아 바꾼 것 중 하나만 실패하면 그것만 되돌리고, 마지막 저장이 끝난 뒤 한 번 다시 읽는다", async () => {
      const { save, result, read, invalidate } = await setup([row("a"), row("b")]);
      const first = deferred();
      const second = deferred();
      save.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

      await act(async () => {
        result.current.mutate({ id: "a", fields: { status: "done", doneAt: "2026-08-23T00:00:00.000Z" } });
        result.current.mutate({ id: "b", fields: { status: "done", doneAt: "2026-08-23T00:00:00.000Z" } });
      });
      await act(async () => first.reject(new Error("fail")));

      expect(read().a.status).toBe("todo");
      expect(read().b.status).toBe("done");
      // 아직 저장 중인 b가 서버의 옛 값으로 되돌아가 보이지 않게, 지금은 다시 읽지 않는다.
      expect(invalidate).not.toHaveBeenCalled();

      await act(async () => second.resolve());
      await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1));
    });

    it("상태가 아닌 수정은 저장이 끝난 뒤에만 반영하고, 실패 안내는 화면에 맡긴다", async () => {
      const { save, result, read } = await setup([row("a")]);
      const pending = deferred();
      save.mockReturnValueOnce(pending.promise);

      await act(async () => {
        result.current.mutate({ id: "a", fields: { title: "새 제목" } });
      });
      expect(read().a).toEqual(row("a"));

      await act(async () => pending.reject(new Error("fail")));
      expect(alertSpy).not.toHaveBeenCalled();
    });
  });
});
