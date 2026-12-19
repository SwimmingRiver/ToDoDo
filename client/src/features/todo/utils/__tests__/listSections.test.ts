import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { buildListSections } from "../listSections";
import type { Todo } from "../../types";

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
  createdAt: "",
  updatedAt: "",
  recurrence: null,
  recurrenceId: null,
  ...overrides,
});

// 시스템 시간 기준 상대 날짜(로컬 정오). UTC 리터럴 금지.
const at = (offsetDays: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
};

const idsOf = (sections: ReturnType<typeof buildListSections>) =>
  Object.fromEntries(sections.map((s) => [s.id, s.todos.map((t) => t.id)]));

describe("buildListSections", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 2026-12-16 수요일 낮(로컬)
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("날짜별로 구간에 분류한다", () => {
    const todos = [
      makeTodo({ id: "yesterday", dueAt: at(-1) }),
      makeTodo({ id: "today", dueAt: at(0) }),
      makeTodo({ id: "tomorrow", dueAt: at(1) }),
      makeTodo({ id: "sunday", dueAt: at(4) }),
      makeTodo({ id: "nextMonday", dueAt: at(5) }),
      makeTodo({ id: "undated" }),
    ];
    expect(idsOf(buildListSections(todos))).toEqual({
      overdue: ["yesterday"],
      today: ["today"],
      thisWeek: ["tomorrow", "sunday"],
      later: ["nextMonday"],
      undated: ["undated"],
    });
  });

  it("제목과 구간 순서가 고정이다", () => {
    const todos = [
      makeTodo({ id: "u" }),
      makeTodo({ id: "l", dueAt: at(9) }),
      makeTodo({ id: "w", dueAt: at(1) }),
      makeTodo({ id: "t", dueAt: at(0) }),
      makeTodo({ id: "o", dueAt: at(-2) }),
    ];
    const sections = buildListSections(todos);
    expect(sections.map((s) => [s.id, s.title])).toEqual([
      ["overdue", "기한 지남"],
      ["today", "오늘"],
      ["thisWeek", "이번 주"],
      ["later", "나중에"],
      ["undated", "날짜 없음"],
    ]);
  });

  it("기간이 오늘을 걸치면 today", () => {
    const todos = [makeTodo({ id: "range", startAt: at(-1), dueAt: at(1) })];
    expect(idsOf(buildListSections(todos))).toEqual({ today: ["range"] });
  });

  it("시작만 어제면 overdue", () => {
    const todos = [makeTodo({ id: "quick", startAt: at(-1) })];
    expect(idsOf(buildListSections(todos))).toEqual({ overdue: ["quick"] });
  });

  it("지난 날짜 반복 대표는 overdue가 아니라 today", () => {
    const todos = [makeTodo({ id: "rec", dueAt: at(-3), recurrenceId: "r1" })];
    expect(idsOf(buildListSections(todos))).toEqual({ today: ["rec"] });
  });

  it("구간 안에서 입력 순서를 유지한다", () => {
    const todos = [
      makeTodo({ id: "b", dueAt: at(3) }),
      makeTodo({ id: "a", dueAt: at(1) }),
      makeTodo({ id: "c", dueAt: at(2) }),
    ];
    expect(idsOf(buildListSections(todos)).thisWeek).toEqual(["b", "a", "c"]);
  });

  it("빈 구간은 결과에 없다", () => {
    expect(buildListSections([])).toEqual([]);
    const sections = buildListSections([makeTodo({ id: "t", dueAt: at(0) })]);
    expect(sections.map((s) => s.id)).toEqual(["today"]);
  });

  it("일요일에는 내일 마감이 이번 주가 아니라 나중에", () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0)); // 일요일
    const todos = [makeTodo({ id: "tomorrow", dueAt: at(1) })];
    expect(idsOf(buildListSections(todos))).toEqual({ later: ["tomorrow"] });
  });
});
