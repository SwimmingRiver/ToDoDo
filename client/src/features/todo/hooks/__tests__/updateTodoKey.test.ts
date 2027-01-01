import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { SAVE_WAIT_MS, enqueueSave, refetchTodos } from "../updateTodoKey";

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

  it("앞 저장이 끝나지 않아도 정해진 시간이 지나면 다음 저장을 보낸다", async () => {
    const second = vi.fn().mockResolvedValue(undefined);
    void enqueueSave(client, "p", () => new Promise(() => {}));
    void enqueueSave(client, "p", second);
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
    expect(second).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(second).toHaveBeenCalled();
  });

  it("다시 읽기는 기다리는 동안 새로 누른 저장까지 끝난 뒤에 한다", async () => {
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const first = deferred();
    const second = deferred();
    void enqueueSave(client, "p", () => first.promise);
    void refetchTodos(client);
    void enqueueSave(client, "q", () => second.promise);
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(invalidate).not.toHaveBeenCalled();
    second.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["todos"] });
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
