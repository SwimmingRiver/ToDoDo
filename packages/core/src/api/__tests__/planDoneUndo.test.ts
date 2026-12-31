import { describe, expect, it, vi } from "vitest";
import type { Todo } from "../../types/todo";

vi.mock("firebase/firestore", () => ({}));

const { planTodoUpdate, planDoneUndo } = await import("../todoApi");

const NOW = "2026-03-10T12:00:00.000Z";
const EARLIER = "2026-03-01T00:00:00.000Z";

const makeTodo = (id: string, overrides: Partial<Todo> = {}): Todo =>
  ({ id, title: "할 일", status: "todo", parentId: null, doneAt: null, ...overrides }) as Todo;

const apply = (todos: Todo[], writes: ReturnType<typeof planTodoUpdate>): Todo[] =>
  todos.map((todo) => ({ ...todo, ...writes.find((write) => write.id === todo.id)?.updates }) as Todo);
const complete = (id: string, todos: Todo[]) => apply(todos, planTodoUpdate(id, { status: "done" }, todos, NOW));
const patch = (todos: Todo[], id: string, updates: Partial<Todo>) =>
  todos.map((todo) => (todo.id === id ? { ...todo, ...updates } : todo));

describe("planDoneUndo", () => {
  const family = [
    makeTodo("p", { status: "doing" }),
    makeTodo("open", { parentId: "p" }),
    makeTodo("doing", { parentId: "p", status: "doing" }),
    makeTodo("done", { parentId: "p", status: "done", doneAt: EARLIER }),
  ];

  it("상위를 완료했다가 되돌리면 하위까지 원래 상태로 돌아가고, 원래 완료였던 하위는 건드리지 않는다", () => {
    const after = complete("p", family);
    const writes = planDoneUndo("p", family, after);
    expect(apply(after, writes)).toEqual(family);
    expect(writes.map((write) => write.id)).not.toContain("done");
  });

  it("마지막 하위를 완료해 상위까지 끝났어도 함께 되돌린다", () => {
    const before = [makeTodo("p", { status: "doing" }), makeTodo("c", { parentId: "p", status: "doing" })];
    const after = complete("c", before);
    expect(after[0].status).toBe("done");
    expect(apply(after, planDoneUndo("c", before, after))).toEqual(before);
  });

  it("누른 할 일을 그 사이 지웠거나 다시 바꿨으면 아무것도 되돌리지 않는다", () => {
    const after = complete("p", family);
    expect(planDoneUndo("p", family, after.filter((todo) => todo.id !== "p"))).toEqual([]);
    expect(planDoneUndo("p", family, patch(after, "p", { status: "doing" }))).toEqual([]);
  });

  it("함께 완료된 하위 중 그 사이 지웠거나 바꾼 것만 빼고 되돌린다", () => {
    const after = complete("p", family);
    const current = patch(after, "doing", { status: "todo" }).filter((todo) => todo.id !== "open");
    expect(planDoneUndo("p", family, current)).toEqual([{ id: "p", updates: { status: "doing", doneAt: null } }]);
  });

  it("그 사이 다른 하위가 바뀌었으면 상위는 예전 값이 아니라 지금 하위들로 다시 계산한다", () => {
    const before = [makeTodo("p"), makeTodo("a", { parentId: "p" }), makeTodo("b", { parentId: "p" })];
    const current = patch(complete("a", before), "b", { status: "doing" });
    expect(planDoneUndo("a", before, current)).toEqual([
      { id: "a", updates: { status: "todo", doneAt: null } },
      { id: "p", updates: { status: "doing", doneAt: null } },
    ]);
  });
});
