import { describe, expect, it, vi } from "vitest";
import type { Todo } from "../../types/todo";

vi.mock("firebase/firestore", () => ({}));

const { planTodoUpdate } = await import("../todoApi");

const NOW = "2026-03-10T12:00:00.000Z";
const EARLIER = "2026-03-01T00:00:00.000Z";

const makeTodo = (overrides: Partial<Todo>): Todo =>
  ({ id: "todo", title: "할 일", status: "todo", parentId: null, doneAt: null, ...overrides }) as Todo;

const updatesOf = (writes: ReturnType<typeof planTodoUpdate>, id: string) =>
  writes.find((write) => write.id === id)?.updates;

// 통계의 완료 추이·연속 기록은 doneAt으로 세므로, 이미 끝난 문서의 완료 시각은 바뀌면 안 된다.
describe("planTodoUpdate 완료 시각", () => {
  it("상위를 완료해도 이미 완료된 하위는 건드리지 않는다", () => {
    const todos = [
      makeTodo({ id: "parent", status: "doing" }),
      makeTodo({ id: "done-child", parentId: "parent", status: "done", doneAt: EARLIER }),
      makeTodo({ id: "open-child", parentId: "parent" }),
    ];

    const writes = planTodoUpdate("parent", { status: "done", doneAt: NOW }, todos, NOW);

    expect(updatesOf(writes, "done-child")).toBeUndefined();
    expect(updatesOf(writes, "open-child")).toEqual({ status: "done", doneAt: NOW });
  });

  it("완료된 하위의 제목만 고치면 완료된 상위의 완료 시각을 유지한다", () => {
    const todos = [
      makeTodo({ id: "parent", status: "done", doneAt: EARLIER }),
      makeTodo({ id: "child", parentId: "parent", status: "done", doneAt: EARLIER }),
    ];

    const writes = planTodoUpdate("child", { title: "새 제목" }, todos, NOW);

    expect(updatesOf(writes, "child")).toEqual({ title: "새 제목" });
    expect(updatesOf(writes, "parent")).toEqual({ status: "done", doneAt: EARLIER });
  });

  it("마지막 하위를 완료하면 상위를 지금 시각으로 완료한다", () => {
    const todos = [
      makeTodo({ id: "parent", status: "doing" }),
      makeTodo({ id: "child", parentId: "parent" }),
    ];

    const writes = planTodoUpdate("child", { status: "done", doneAt: NOW }, todos, NOW);

    expect(updatesOf(writes, "parent")).toEqual({ status: "done", doneAt: NOW });
  });

  it("이미 완료된 할 일을 다시 완료로 골라도 처음 완료 시각을 유지한다", () => {
    const todos = [makeTodo({ id: "todo", status: "done", doneAt: EARLIER })];

    const writes = planTodoUpdate("todo", { status: "done", doneAt: NOW }, todos, NOW);

    expect(updatesOf(writes, "todo")).toEqual({ status: "done", doneAt: EARLIER });
  });

  it("완료를 취소하면 완료 시각을 비운다", () => {
    const todos = [makeTodo({ id: "todo", status: "done", doneAt: EARLIER })];

    const writes = planTodoUpdate("todo", { status: "doing" }, todos, NOW);

    expect(updatesOf(writes, "todo")).toEqual({ status: "doing", doneAt: null });
  });
});
