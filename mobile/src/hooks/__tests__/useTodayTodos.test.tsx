import { renderHook } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { Todo } from "@tododo/core";

const mockUseTodos = jest.fn();
jest.mock("../useTodos", () => ({ useTodos: () => mockUseTodos() }));

const mockUpdateMutate = jest.fn();
jest.mock("../useUpdateTodo", () => ({ useUpdateTodo: () => ({ mutate: mockUpdateMutate }) }));

const makeTodo = (overrides: Partial<Todo>): Todo => ({
  id: "id",
  userId: "u1",
  title: "title",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  ...overrides,
});

describe("useTodayTodos", () => {
  // @testing-library/react-native@14의 renderHook()도 render()와 마찬가지로
  // async 함수다 — 반드시 await한다(result.current를 즉시 읽으면 아직 준비 전).
  //
  // getDaysLeft(due.ts)가 실제 시스템 시각(new Date())을 기준으로 삼으므로,
  // "2026-06-16 dueAt은 danger가 아니어야 한다" 같은 마커 판정이 실행 시점의
  // 실제 날짜에 좌우되지 않도록 반드시 고정한다.
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("선택 날짜에 해당하는 항목만 진행중/완료로 분리한다", async () => {
    mockUseTodos.mockReturnValue({
      data: [
        makeTodo({ id: "a", dueAt: new Date(2026, 5, 15, 9).toISOString(), status: "todo" }),
        makeTodo({ id: "b", dueAt: new Date(2026, 5, 15, 9).toISOString(), status: "done", doneAt: "2026-06-15T01:00:00.000Z" }),
        makeTodo({ id: "c", dueAt: new Date(2026, 5, 16, 9).toISOString() }),
      ],
      isLoading: false,
      isError: false,
    });

    const { useTodayTodos } = await import("../useTodayTodos");
    const { result } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));

    expect(result.current.inProgressTodos.map((t) => t.id)).toEqual(["a"]);
    expect(result.current.doneTodos.map((t) => t.id)).toEqual(["b"]);
    expect(result.current.totalCount).toBe(2);
    expect(result.current.doneCount).toBe(1);
  });

  it("dueAt 기준 마커를 계산한다(range 확장 안 함)", async () => {
    mockUseTodos.mockReturnValue({
      data: [
        makeTodo({ id: "danger", dueAt: new Date(2026, 5, 10, 9).toISOString(), status: "todo" }),
        makeTodo({ id: "normal", dueAt: new Date(2026, 5, 16, 9).toISOString(), status: "todo" }),
      ],
      isLoading: false,
      isError: false,
    });

    const { useTodayTodos } = await import("../useTodayTodos");
    // windowStart는 "2026-06-10"이어야 아래에서 검사하는 06-10/06-12/06-16이
    // 모두 7일 스트립(06-10~06-16) 범위 안에 든다. selectedDate("2026-06-15")와
    // 동일한 값을 넘기면 스트립이 06-15~06-21이 되어 06-10/06-12 키가 아예
    // 생성되지 않는다(웹 참조 구현 client/src/features/today/hooks/useTodayTodos.ts와
    // 그 테스트가 windowStart 밖 키는 undefined임을 명시적으로 검증함).
    const { result } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-10"));

    expect(result.current.markers["2026-06-10"]).toBe("danger");
    expect(result.current.markers["2026-06-16"]).toBe("normal");
    expect(result.current.markers["2026-06-12"]).toBe("none");
  });

  it("toggleDone은 완료↔미완료 상태와 doneAt을 함께 갱신하도록 mutate를 호출한다", async () => {
    mockUseTodos.mockReturnValue({ data: [], isLoading: false, isError: false });
    const { useTodayTodos } = await import("../useTodayTodos");
    const { result } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));

    const todo = makeTodo({ id: "a", status: "todo", title: "제목" });
    result.current.toggleDone(todo);

    expect(mockUpdateMutate).toHaveBeenCalledWith({
      id: "a",
      fields: { status: "done", doneAt: expect.any(String) },
      title: "제목",
    });
  });

  describe("놓친 일·날짜 종류", () => {
    const missed = (id: string, day: number, extra: Partial<Todo> = {}) =>
      makeTodo({ id, dueAt: new Date(2026, 5, day, 9).toISOString(), ...extra });

    it("dateKind를 오늘/지난/미래로 나눈다", async () => {
      mockUseTodos.mockReturnValue({ data: [], isLoading: false, isError: false });
      const { useTodayTodos } = await import("../useTodayTodos");
      expect((await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"))).result.current.dateKind).toBe("today");
      expect((await renderHook(() => useTodayTodos("2026-06-14", "2026-06-14"))).result.current.dateKind).toBe("past");
      expect((await renderHook(() => useTodayTodos("2026-06-16", "2026-06-16"))).result.current.dateKind).toBe("future");
    });

    it("오늘에서만 놓친 일을 최근 것부터 채운다", async () => {
      mockUseTodos.mockReturnValue({
        data: [missed("old", 10), missed("recent", 14), missed("rec", 13, { recurrenceId: "r1" }), missed("arch", 12, { overdueArchived: true })],
        isLoading: false,
        isError: false,
      });
      const { useTodayTodos } = await import("../useTodayTodos");
      const today = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
      expect(today.result.current.missedTodos.map((t) => t.id)).toEqual(["recent", "old"]);
      const past = await renderHook(() => useTodayTodos("2026-06-14", "2026-06-14"));
      expect(past.result.current.missedTodos).toEqual([]);
    });

    it("오늘 범위에 든 항목은 놓친 일에서 뺀다", async () => {
      mockUseTodos.mockReturnValue({
        data: [makeTodo({ id: "range", startAt: new Date(2026, 5, 13).toISOString(), dueAt: new Date(2026, 5, 16, 9).toISOString() })],
        isLoading: false,
        isError: false,
      });
      const { useTodayTodos } = await import("../useTodayTodos");
      const { result } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
      expect(result.current.missedTodos).toEqual([]);
    });

    it("오늘 끝낸 놓친 일은 완료·진행률에 합치고, 반복 회차는 합치지 않는다", async () => {
      const doneToday = new Date(2026, 5, 15, 10).toISOString();
      mockUseTodos.mockReturnValue({
        data: [
          missed("d1", 10, { status: "done", doneAt: doneToday }),
          missed("d2", 10, { status: "done", doneAt: doneToday, recurrenceId: "r1" }),
        ],
        isLoading: false,
        isError: false,
      });
      const { useTodayTodos } = await import("../useTodayTodos");
      const { result } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
      expect(result.current.doneTodos.map((t) => t.id)).toEqual(["d1"]);
      expect(result.current.totalCount).toBe(1);
      expect(result.current.doneCount).toBe(1);
    });

    const load = async (todos: Todo[], selected: string) => {
      mockUseTodos.mockReturnValue({ data: todos, isLoading: false, isError: false });
      const { useTodayTodos } = await import("../useTodayTodos");
      return renderHook(() => useTodayTodos(selected, selected));
    };

    it("오늘: 어제 마감 미완료는 missedTodos에만 있고 진행 목록·totalCount에는 없다", async () => {
      const { result } = await load([missed("m1", 14)], "2026-06-15");
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(["m1"]);
      expect(result.current.inProgressTodos).toHaveLength(0);
      expect(result.current.totalCount).toBe(0);
    });

    it("오늘: doneAt이 어제인 놓친 일은 doneTodos에 없다", async () => {
      const { result } = await load(
        [missed("d2", 13, { status: "done", doneAt: new Date(2026, 5, 14, 20).toISOString() })],
        "2026-06-15",
      );
      expect(result.current.doneTodos).toHaveLength(0);
      expect(result.current.doneCount).toBe(0);
      expect(result.current.totalCount).toBe(0);
    });

    it("오늘: 보관(overdueArchived)된 완료 항목은 합치지 않는다", async () => {
      const { result } = await load(
        [missed("arch", 14, { status: "done", overdueArchived: true, doneAt: new Date(2026, 5, 15, 8).toISOString() })],
        "2026-06-15",
      );
      expect(result.current.doneTodos).toHaveLength(0);
    });

    it("지난·미래 날짜에서는 오늘 끝낸 놓친 일을 합치지 않는다", async () => {
      const done = missed("d1", 10, { status: "done", doneAt: new Date(2026, 5, 15, 8).toISOString() });
      for (const date of ["2026-06-14", "2026-06-16"]) {
        const { result } = await load([done], date);
        expect(result.current.doneTodos).toHaveLength(0);
        expect(result.current.totalCount).toBe(0);
        expect(result.current.missedTodos).toEqual([]);
      }
    });

    it("오늘: 끝낸 놓친 일은 범위 항목과 합쳐 doneAt 내림차순이고 totalCount가 2다", async () => {
      const { result } = await load(
        [
          makeTodo({ id: "in-range", status: "done", dueAt: new Date(2026, 5, 15, 10).toISOString(), doneAt: new Date(2026, 5, 15, 7).toISOString() }),
          missed("missed-done", 14, { status: "done", doneAt: new Date(2026, 5, 15, 8).toISOString() }),
        ],
        "2026-06-15",
      );
      expect(result.current.doneTodos.map((t) => t.id)).toEqual(["missed-done", "in-range"]);
      expect(result.current.totalCount).toBe(2);
    });

    it("놓친 일을 체크했다가 풀면(done→todo, doneAt null) 다시 놓친 일로 돌아온다", async () => {
      const todo = missed("u", 14, { title: "제목" });
      mockUseTodos.mockReturnValue({ data: [todo], isLoading: false, isError: false });
      const { useTodayTodos } = await import("../useTodayTodos");
      const { result, rerender } = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(["u"]);

      // 체크: 놓친 일에서 빠지고 완료에 합쳐진다.
      const checkedAt = new Date(2026, 5, 15, 8).toISOString();
      const done = { ...todo, status: "done" as const, doneAt: checkedAt };
      mockUseTodos.mockReturnValue({ data: [done], isLoading: false, isError: false });
      await rerender({});
      expect(result.current.missedTodos).toHaveLength(0);
      expect(result.current.doneTodos.map((t) => t.id)).toEqual(["u"]);

      // 해제: toggleDone이 done→todo, doneAt null로 갱신하고, 반영되면 놓친 일로 돌아온다.
      mockUpdateMutate.mockClear();
      result.current.toggleDone(done);
      expect(mockUpdateMutate).toHaveBeenCalledWith({
        id: "u",
        fields: { status: "todo", doneAt: null },
        title: "제목",
      });
      mockUseTodos.mockReturnValue({ data: [{ ...done, status: "todo", doneAt: null }], isLoading: false, isError: false });
      await rerender({});
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(["u"]);
      expect(result.current.doneTodos).toHaveLength(0);
    });

    it("자정을 넘겨 다시 렌더하면 놓친 일이 갱신된다", async () => {
      mockUseTodos.mockReturnValue({ data: [missed("a", 15)], isLoading: false, isError: false });
      const { useTodayTodos } = await import("../useTodayTodos");
      const { result, rerender } = await renderHook(
        ({ d }: { d: string }) => useTodayTodos(d, d),
        { initialProps: { d: "2026-06-15" } },
      );
      expect(result.current.missedTodos).toEqual([]);
      jest.setSystemTime(new Date(2026, 5, 16, 0, 5));
      await rerender({ d: "2026-06-15" });
      expect(result.current.dateKind).toBe("past");
      await rerender({ d: "2026-06-16" });
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(["a"]);
    });
  });

  it("재조회만 실패했으면(받아 둔 목록이 있으면) 에러로 보지 않는다", async () => {
    const { useTodayTodos } = await import("../useTodayTodos");
    mockUseTodos.mockReturnValue({ data: [], isLoading: false, isError: true });
    const kept = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
    expect(kept.result.current.isError).toBe(false);
    mockUseTodos.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    const failed = await renderHook(() => useTodayTodos("2026-06-15", "2026-06-15"));
    expect(failed.result.current.isError).toBe(true);
  });
});
