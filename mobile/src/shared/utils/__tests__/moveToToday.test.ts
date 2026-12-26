import { describe, it, expect } from "@jest/globals";
import type { Todo } from "@tododo/core";
import { planMoveToToday } from "../moveToToday";

const NOW = new Date(2026, 5, 14, 9, 0);
const at = (offsetDays: number, h: number, m = 0, base = NOW) => {
  const d = new Date(base);
  d.setDate(d.getDate() + offsetDays);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
const make = (overrides: Partial<Todo> = {}): Todo => ({
  id: "t", userId: "u", title: "할 일", status: "todo", priority: "medium",
  startAt: null, dueAt: null, doneAt: null, parentId: null, order: 0,
  createdAt: at(-9, 0), updatedAt: at(-9, 0), ...overrides,
});
const local = (iso: string | null) => {
  const d = new Date(iso as string);
  return [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()];
};

describe("planMoveToToday", () => {
  it("마감이 있으면 날짜만 오늘로 바꾸고 로컬 시각과 시작은 유지한다", () => {
    const startAt = at(-5, 9);
    const dueAt = at(-3, 18, 30);
    const [patch] = planMoveToToday([make({ startAt, dueAt })], NOW);
    expect(local(patch.dueAt)).toEqual([2026, 5, 14, 18, 30]);
    expect(patch.startAt).toBe(startAt);
    expect(patch.prev).toEqual({ startAt, dueAt });
  });

  it("시작만 있으면 시작을 오늘 로컬 00:00으로 옮기고 마감은 비워 둔다", () => {
    const [patch] = planMoveToToday([make({ startAt: at(-2, 10) })], NOW);
    expect(local(patch.startAt)).toEqual([2026, 5, 14, 0, 0]);
    expect(patch.dueAt).toBeNull();
  });

  it("반복 회차·완료·보관·아직 안 지난 것·날짜 없는 것은 옮기지 않는다", () => {
    const dueAt = at(-1, 10);
    expect(
      planMoveToToday(
        [
          make({ dueAt, recurrenceId: "r" }),
          make({ dueAt, status: "done" }),
          make({ dueAt, overdueArchived: true }),
          make({ dueAt: at(0, 8) }),
          make(),
        ],
        NOW,
      ),
    ).toEqual([]);
  });

  it("시작이 새 마감보다 늦어지는 항목은 옮기지 않는다", () => {
    expect(planMoveToToday([make({ startAt: at(0, 20), dueAt: at(-1, 8) })], NOW)).toEqual([]);
  });

  it.each([[0, 0], [23, 59]])("로컬 %i:%i에도 날짜가 밀리지 않는다", (h, m) => {
    const now = new Date(2026, 5, 14, h, m);
    const [patch] = planMoveToToday([make({ dueAt: at(-2, 18, 30, now) })], now);
    expect(local(patch.dueAt)).toEqual([2026, 5, 14, 18, 30]);
  });

  it("서머타임 전환일(미국 2027-03-14)에도 로컬 시각을 유지한다", () => {
    const now = new Date(2027, 2, 14, 12, 0);
    const [patch] = planMoveToToday([make({ dueAt: at(-3, 18, 30, now) })], now);
    expect(local(patch.dueAt)).toEqual([2027, 2, 14, 18, 30]);
  });
});
