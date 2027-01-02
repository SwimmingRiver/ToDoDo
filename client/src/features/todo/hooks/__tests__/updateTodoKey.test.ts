import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { Todo } from "../../types";
import { SAVE_WAIT_MS, enqueueSave, readKeepingUnsaved } from "../updateTodoKey";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe("저장 대기열", () => {
  let client: QueryClient;
  beforeEach(() => {
    vi.useFakeTimers();
    client = new QueryClient();
  });
  afterEach(() => vi.useRealTimers());

  it("같은 가족의 저장은 차례로, 다른 가족의 저장은 바로 실행한다", async () => {
    const first = deferred();
    const second = vi.fn().mockResolvedValue(undefined);
    const other = vi.fn().mockResolvedValue(undefined);
    void enqueueSave(client, "p", () => first.promise);
    void enqueueSave(client, "p", second);
    void enqueueSave(client, "q", other);
    await vi.advanceTimersByTimeAsync(0);
    expect(other).toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(second).toHaveBeenCalled();
  });

  it("보낸 저장이 끝나지 않으면 정해진 시간 뒤에 다음 저장을 보낸다", async () => {
    const first = deferred();
    const second = vi.fn().mockResolvedValue(undefined);
    void enqueueSave(client, "p", (onSent) => {
      onSent();
      return first.promise;
    });
    void enqueueSave(client, "p", second);
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
    expect(second).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(second).toHaveBeenCalled();
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
  });

  it("앞 저장이 아직 서버를 읽는 중이면 오래 걸려도 앞지르지 않는다", async () => {
    const order: string[] = [];
    const reading = deferred();
    void enqueueSave(client, "p", async (onSent) => {
      await reading.promise;
      order.push("완료");
      onSent();
    });
    void enqueueSave(client, "p", async () => void order.push("실행 취소"));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS * 3);
    expect(order).toEqual([]);
    reading.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(["완료", "실행 취소"]);
  });

  describe("저장 중에 다시 읽기", () => {
    const todo = (id: string, overrides: Partial<Todo> = {}) =>
      ({ id, parentId: null, status: "todo", doneAt: null, dueAt: "옛 날짜", ...overrides }) as Todo;
    const shown = todo("a", { status: "done", doneAt: "방금" });
    const read = (fromServer: Promise<Todo>) =>
      readKeepingUnsaved(client, () => fromServer, (server, keep) => keep(server, shown));

    it("상태를 저장 중인 할 일은 상태만 지키고, 나머지는 서버 값을 쓴다", async () => {
      const save = deferred();
      void enqueueSave(client, "a", () => save.promise);
      await expect(read(Promise.resolve(todo("a", { dueAt: "새 날짜" })))).resolves.toEqual(
        todo("a", { status: "done", doneAt: "방금", dueAt: "새 날짜" }),
      );
      save.resolve();
      await vi.advanceTimersByTimeAsync(0);
    });

    it("내용 전체를 저장 중이면 화면 값을 지킨다", async () => {
      const save = deferred();
      void enqueueSave(client, "a", () => save.promise, "all");
      await expect(read(Promise.resolve(todo("a", { dueAt: "새 날짜" })))).resolves.toBe(shown);
      save.resolve();
      await vi.advanceTimersByTimeAsync(0);
    });

    it("읽는 도중 저장이 끝나도 응답에 담긴 저장 전 상태를 쓰지 않는다", async () => {
      const save = deferred();
      let respond!: (value: Todo) => void;
      void enqueueSave(client, "a", () => save.promise);
      const result = read(new Promise((resolve) => (respond = resolve)));
      save.resolve();
      await vi.advanceTimersByTimeAsync(0);
      respond(todo("a"));
      await expect(result).resolves.toMatchObject({ status: "done" });
    });

    it("저장이 끝난 뒤 시작한 읽기는 서버 값을 그대로 쓴다", async () => {
      await enqueueSave(client, "a", async () => {});
      await expect(read(Promise.resolve(todo("a")))).resolves.toEqual(todo("a"));
    });
  });

  it("저장이 남았을 때만 탭을 닫기 전에 물어본다", async () => {
    const isBlocked = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const save = deferred();
    expect(isBlocked()).toBe(false);
    void enqueueSave(client, "p", () => save.promise);
    expect(isBlocked()).toBe(true);
    save.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(isBlocked()).toBe(false);
  });
});
