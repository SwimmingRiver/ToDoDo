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
      tomorrow: ["tomorrow"],
      thisWeek: ["sunday"],
      later: ["nextMonday"],
      undated: ["undated"],
    });
  });

  it("제목과 구간 순서가 고정이다", () => {
    const todos = [
      makeTodo({ id: "u" }),
      makeTodo({ id: "l", dueAt: at(9) }),
      makeTodo({ id: "m", dueAt: at(1) }),
      makeTodo({ id: "w", dueAt: at(3) }),
      makeTodo({ id: "t", dueAt: at(0) }),
      makeTodo({ id: "o", dueAt: at(-2) }),
    ];
    const sections = buildListSections(todos);
    expect(sections.map((s) => [s.id, s.title])).toEqual([
      ["overdue", "기한 지남"],
      ["today", "오늘"],
      ["tomorrow", "내일"],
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
    expect(idsOf(buildListSections(todos)).thisWeek).toEqual(["b", "c"]);
  });

  it("빈 구간은 결과에 없다", () => {
    expect(buildListSections([])).toEqual([]);
    const sections = buildListSections([makeTodo({ id: "t", dueAt: at(0) })]);
    expect(sections.map((s) => s.id)).toEqual(["today"]);
  });

  it("일요일에는 내일(월요일) 마감이 '나중에'가 아니라 '내일'이고, 이번 주 구간은 없다", () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0)); // 일요일
    const todos = [
      makeTodo({ id: "tomorrow", dueAt: at(1) }),
      makeTodo({ id: "tuesday", dueAt: at(2) }),
    ];
    expect(idsOf(buildListSections(todos))).toEqual({ tomorrow: ["tomorrow"], later: ["tuesday"] });
  });

  it("토요일에는 내일(일요일) 마감이 '내일'이고 이번 주 구간은 비어 있다", () => {
    vi.setSystemTime(new Date(2026, 11, 19, 12, 0, 0)); // 토요일
    const todos = [
      makeTodo({ id: "sunday", dueAt: at(1) }),
      makeTodo({ id: "monday", dueAt: at(2) }),
    ];
    expect(idsOf(buildListSections(todos))).toEqual({ tomorrow: ["sunday"], later: ["monday"] });
  });

  it("월요일에는 화~일요일이 이번 주, 내일(화요일)은 '내일'", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 12, 0, 0)); // 월요일
    const todos = [
      makeTodo({ id: "tue", dueAt: at(1) }),
      makeTodo({ id: "wed", dueAt: at(2) }),
      makeTodo({ id: "sun", dueAt: at(6) }),
      makeTodo({ id: "nextMon", dueAt: at(7) }),
    ];
    expect(idsOf(buildListSections(todos))).toEqual({
      tomorrow: ["tue"],
      thisWeek: ["wed", "sun"],
      later: ["nextMon"],
    });
  });

  it("자정을 넘기면 같은 일이 내일 → 오늘 구간으로 옮겨 간다", () => {
    const todos = [makeTodo({ id: "x", dueAt: at(1) })];
    expect(idsOf(buildListSections(todos))).toEqual({ tomorrow: ["x"] });
    vi.setSystemTime(new Date(2026, 11, 17, 0, 0, 1)); // 다음 날 00:00:01
    expect(idsOf(buildListSections(todos))).toEqual({ today: ["x"] });
  });

  it("시작이 내일·마감이 모레인 기간 일정은 마감 기준 이번 주, 시작만 내일이면 내일", () => {
    const todos = [
      makeTodo({ id: "range", startAt: at(1), dueAt: at(2) }),
      makeTodo({ id: "startOnly", startAt: at(1) }),
    ];
    expect(idsOf(buildListSections(todos))).toEqual({ tomorrow: ["startOnly"], thisWeek: ["range"] });
  });

  it("마감이 내일이어도 기간이 오늘을 걸치면 오늘", () => {
    const todos = [makeTodo({ id: "span", startAt: at(0), dueAt: at(1) })];
    expect(idsOf(buildListSections(todos))).toEqual({ today: ["span"] });
  });
});
