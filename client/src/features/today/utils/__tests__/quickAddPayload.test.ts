import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseQuickInput } from "@tododo/core/dist/quickInput/index.js";
import { parseLocalDateOnly, toDateKey } from "@/shared/utils/date";
import { toQuickAddRequest } from "../quickAddPayload";

// 2026-03-11(수) 현지 10:00 — 값은 여기서만 정하고 기대값은 모두 이 시각에서 계산한다.
const NOW = new Date(2026, 2, 11, 10, 0, 0, 0);

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const at = (d: Date, h = 0, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

const run = (text: string, dateKey: string) => {
  const now = new Date();
  const result = parseQuickInput(text, now, { baseDate: parseLocalDateOnly(dateKey) });
  return toQuickAddRequest(result, dateKey);
};

describe("toQuickAddRequest", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("아무것도 인식되지 않으면 기존 빠른 추가와 같은 단일 payload", () => {
    const dateKey = toDateKey(addDays(NOW, 2));
    const req = run("장보기", dateKey);
    expect(req.kind).toBe("single");
    expect(req.todo).toMatchObject({
      title: "장보기",
      description: "",
      priority: "medium",
      startAt: parseLocalDateOnly(dateKey).toISOString(),
      dueAt: null,
    });
    expect(req.landingDateKey).toBe(dateKey);
  });

  it("내일 오후 3시 → 내일 15:00 시작, 마감 없음", () => {
    const tomorrow = addDays(NOW, 1);
    const req = run("내일 오후 3시 보고서 제출", toDateKey(NOW));
    expect(req.kind).toBe("single");
    expect(req.todo.title).toBe("보고서 제출");
    expect(req.todo.startAt).toBe(at(tomorrow, 15).toISOString());
    expect(req.todo.dueAt).toBeNull();
    expect(req.landingDateKey).toBe(toDateKey(tomorrow));
  });

  it("금요일까지 → 그 금요일 로컬 00:00 마감, 시작 없음", () => {
    const friday = addDays(NOW, (5 - NOW.getDay() + 7) % 7 || 7);
    const req = run("금요일까지 기획안", toDateKey(NOW));
    expect(req.kind).toBe("single");
    expect(req.todo.title).toBe("기획안");
    expect(req.todo.dueAt).toBe(at(friday).toISOString());
    expect(req.todo.startAt).toBeNull();
    // 00:00은 "시각 없음"이다. 기본 알림(30분 전)이 전날 23:30에 울리지 않도록 알림을 끈다.
    expect(req.todo.reminderOffsetMinutes).toBe("off");
    expect(req.landingDateKey).toBe(toDateKey(friday));
  });

  it("마감에 시각이 있으면 알림은 사용자 기본값을 따른다(필드를 넣지 않는다)", () => {
    const req = run("내일 오후 3시까지 기획안", toDateKey(NOW));
    expect(req.todo.dueAt).toBe(at(addDays(NOW, 1), 15).toISOString());
    expect(req.todo).not.toHaveProperty("reminderOffsetMinutes");
  });

  it("반복에 시각이 있는지 알려 준다(없으면 회차마다 00:00 마감이 되므로 화면이 막는다)", () => {
    const without = run("매일 운동", toDateKey(NOW));
    const withTime = run("매일 오전 9시 운동", toDateKey(NOW));
    expect(without.kind === "recurring" && without.hasTime).toBe(false);
    expect(withTime.kind === "recurring" && withTime.hasTime).toBe(true);
  });

  it("매주 월 → 반복, 시작일은 선택한 날짜", () => {
    const dateKey = toDateKey(NOW);
    const req = run("매주 월 회의", dateKey);
    expect(req.kind).toBe("recurring");
    expect(req.todo.title).toBe("회의");
    expect(req.todo.recurrence).toMatchObject({ type: "weekly", weekdays: [1] });
    expect(req.todo.startAt).toBe(parseLocalDateOnly(dateKey).toISOString());
    expect(req.todo.dueAt).toBeNull();
  });

  it("반복의 landingDateKey는 첫 회차 날짜다(수요일에 '매주 월' → 다음 월요일)", () => {
    const firstMonday = addDays(NOW, (1 - NOW.getDay() + 7) % 7 || 7);
    const req = run("매주 월 회의", toDateKey(NOW));
    expect(req.kind === "recurring" && req.hasOccurrence).toBe(true);
    expect(req.landingDateKey).toBe(toDateKey(firstMonday));
  });

  it("4주 안에 회차가 하나도 없으면 hasOccurrence=false, landingDateKey는 시작일", () => {
    // 이미 지난 날짜(어제)의 매달 반복 → 다음 달로 밀려 4주를 넘는다
    const yesterday = addDays(NOW, -1);
    const monthly = run(`매월 ${yesterday.getDate()}일 정산`, toDateKey(NOW));
    expect(monthly.kind === "recurring" && monthly.hasOccurrence).toBe(false);
    expect(monthly.landingDateKey).toBe(toDateKey(new Date(monthly.todo.startAt!)));

    // 4주 넘게 뒤에 시작하는 매일 반복
    const far = addDays(NOW, 60);
    const later = run(`${far.getMonth() + 1}월 ${far.getDate()}일 매일 운동`, toDateKey(NOW));
    expect(later.kind === "recurring" && later.hasOccurrence).toBe(false);
    expect(later.landingDateKey).toBe(toDateKey(far));
  });

  it("매일 + 날짜까지 → 종료일은 로컬 키, 시작은 선택한 날짜", () => {
    const end = addDays(NOW, 20);
    const dateKey = toDateKey(NOW);
    const req = run(`매일 운동 ${end.getMonth() + 1}월 ${end.getDate()}일까지`, dateKey);
    expect(req.kind).toBe("recurring");
    expect(req.todo.recurrence).toMatchObject({
      type: "daily",
      endType: "untilDate",
      endDate: toDateKey(end),
    });
    expect(req.todo.startAt).toBe(parseLocalDateOnly(dateKey).toISOString());
    expect(req.todo.dueAt).toBeNull();
    expect(req.landingDateKey).toBe(dateKey);
    expect(req.kind === "recurring" && req.hasOccurrence).toBe(true);
  });

  it("늦은 밤 시각도 로컬 날짜 키로 계산한다(UTC 날짜로 어긋나지 않음)", () => {
    vi.setSystemTime(new Date(2026, 2, 11, 23, 30));
    const tomorrow = addDays(new Date(), 1);
    const req = run("내일 오후 11시 30분 야식", toDateKey(new Date()));
    expect(req.todo.startAt).toBe(at(tomorrow, 23, 30).toISOString());
    expect(req.landingDateKey).toBe(toDateKey(tomorrow));
  });

  it("제목은 100자로 자른다", () => {
    const req = run("가".repeat(150), toDateKey(NOW));
    expect(req.todo.title).toHaveLength(100);
  });
});
