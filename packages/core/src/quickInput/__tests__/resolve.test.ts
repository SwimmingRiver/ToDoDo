import { describe, it, expect } from "vitest";
import { parseQuickInput } from "../index";
import { formatTimeLabel } from "../labels";
import { makeNow } from "./testNow";

const at = (base: Date, days: number, hour = 0, minute = 0): Date =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hour, minute);

const key = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const monthDayText = (d: Date): string => `${d.getMonth() + 1}월 ${d.getDate()}일`;

// 월요일 정오: "금요일"은 +4일
const now = makeNow({ weekday: 1, hour: 12 });

describe("시작(startAt)", () => {
  it("날짜+시간 → startAt 합침, dueAt null", () => {
    const r = parseQuickInput("내일 오후 3시 보고서 제출", now);
    expect(r.title).toBe("보고서 제출");
    expect(r.tokens).toHaveLength(2);
    expect(r.startAt).toEqual(at(now, 1, 15));
    expect(r.startAt!.getHours()).toBe(15);
    expect(r.dueAt).toBeNull();
    expect(r.recurrence).toBeNull();
  });

  it("날짜만 → 그 날 로컬 00:00", () => {
    const r = parseQuickInput("모레 회의", now);
    expect(r.startAt).toEqual(at(now, 2));
    expect(r.startAt!.getHours()).toBe(0);
    expect(r.dueAt).toBeNull();
  });

  it("시간만 → 오늘 날짜 + 시각, 지난 시각도 내일로 밀지 않음", () => {
    const r = parseQuickInput("오전 9시 회의", now); // now는 12시
    expect(r.startAt).toEqual(at(now, 0, 9));
    expect(r.dueAt).toBeNull();
  });

  it("날짜·시간 없음 → 둘 다 null", () => {
    const r = parseQuickInput("보고서 제출", now);
    expect(r.startAt).toBeNull();
    expect(r.dueAt).toBeNull();
    expect(r.recurrence).toBeNull();
  });
});

describe("마감(dueAt)", () => {
  it("금요일까지 → dueAt 금요일 00:00, startAt null", () => {
    const r = parseQuickInput("금요일까지 기획안", now);
    expect(r.title).toBe("기획안");
    expect(r.dueAt).toEqual(at(now, 4));
    expect(r.startAt).toBeNull();
  });

  it("금요일 오후 3시까지 → dueAt 금요일 15:00", () => {
    const r = parseQuickInput("금요일 오후 3시까지 기획안", now);
    expect(r.dueAt).toEqual(at(now, 4, 15));
    expect(r.dueAt!.getHours()).toBe(15);
    expect(r.startAt).toBeNull();
  });

  it("금요일까지 오후 3시 → 같은 값", () => {
    const r = parseQuickInput("금요일까지 오후 3시 기획안", now);
    expect(r.dueAt).toEqual(at(now, 4, 15));
    expect(r.startAt).toBeNull();
  });

  it("날짜와 시간이 떨어져 있어도 한쪽 까지면 합친 값이 dueAt", () => {
    const r = parseQuickInput("금요일까지 기획안 오후 3시 검토", now);
    expect(r.title).toBe("기획안 검토");
    expect(r.dueAt).toEqual(at(now, 4, 15));
    expect(r.startAt).toBeNull();
    const r2 = parseQuickInput("금요일 기획안 오후 3시까지", now);
    expect(r2.dueAt).toEqual(at(now, 4, 15));
    expect(r2.startAt).toBeNull();
  });

  it("오후 3시까지(날짜 없음) → 오늘 15:00", () => {
    const r = parseQuickInput("오후 3시까지 보고", now);
    expect(r.dueAt).toEqual(at(now, 0, 15));
    expect(r.startAt).toBeNull();
  });

  it("baseDate를 주면 그 날짜 기준", () => {
    const baseDate = at(now, 10, 8, 30);
    const r = parseQuickInput("오후 3시까지 보고", now, { baseDate });
    expect(r.dueAt).toEqual(at(now, 10, 15));
    const r2 = parseQuickInput("오후 3시 보고", now, { baseDate });
    expect(r2.startAt).toEqual(at(now, 10, 15));
  });

  it("까지 붙은 시간 칩 라벨은 마감 · 접두", () => {
    const r = parseQuickInput("오후 3시까지 보고", now);
    expect(r.tokens[0].label).toBe(`마감 · ${formatTimeLabel(15, 0)}`);
    const r2 = parseQuickInput("오후 3시 보고", now);
    expect(r2.tokens[0].label).toBe(formatTimeLabel(15, 0));
  });
});

describe("반복", () => {
  it("매주 월 회의 → weekly [1], startAt 오늘 00:00, dueAt null", () => {
    const r = parseQuickInput("매주 월 회의", now);
    expect(r.title).toBe("회의");
    expect(r.recurrence).toEqual({
      type: "weekly",
      weekdays: [1],
      endType: "indefinite",
      endDate: null,
    });
    expect(r.startAt).toEqual(at(now, 0));
    expect(r.dueAt).toBeNull();
  });

  it("매일 + 시간 → startAt 오늘 + 시각, 시간의 까지는 무시", () => {
    const r = parseQuickInput("매일 오후 3시까지 운동", now);
    expect(r.recurrence).toEqual({ type: "daily", endType: "indefinite", endDate: null });
    expect(r.startAt).toEqual(at(now, 0, 15));
    expect(r.dueAt).toBeNull();
  });

  it("매일 운동 N월 N일까지 → untilDate, endDate 로컬 키, 시작일 = 오늘", () => {
    const end = at(now, 10);
    const r = parseQuickInput(`매일 운동 ${monthDayText(end)}까지`, now);
    expect(r.title).toBe("운동");
    expect(r.tokens.map((t) => t.kind)).toEqual(["recurrence", "date"]);
    expect(r.recurrence).toEqual({ type: "daily", endType: "untilDate", endDate: key(end) });
    expect(r.startAt).toEqual(at(now, 0));
    expect(r.dueAt).toBeNull();
  });

  it("종료일 + 시간 → startAt 오늘 + 시각", () => {
    const end = at(now, 10);
    const r = parseQuickInput(`매일 오전 7시 운동 ${monthDayText(end)}까지`, now);
    expect(r.recurrence).toMatchObject({ endType: "untilDate", endDate: key(end) });
    expect(r.startAt).toEqual(at(now, 0, 7));
  });

  it("종료일이 시작일보다 앞서면 날짜 칩을 빼고 무기한", () => {
    const baseDate = at(now, 5);
    const r = parseQuickInput("매일 운동 내일까지", now, { baseDate });
    expect(r.tokens.map((t) => t.kind)).toEqual(["recurrence"]);
    expect(r.title).toBe("운동 내일까지");
    expect(r.recurrence).toEqual({ type: "daily", endType: "indefinite", endDate: null });
    expect(r.startAt).toEqual(at(now, 5));
    expect(r.dueAt).toBeNull();
  });

  it("까지 없는 날짜는 반복 시작일", () => {
    const r = parseQuickInput("모레 오후 2시 매일 운동", now);
    expect(r.recurrence).toEqual({ type: "daily", endType: "indefinite", endDate: null });
    expect(r.startAt).toEqual(at(now, 2, 14));
    expect(r.dueAt).toBeNull();
  });

  it("매주(요일 없음) → 시작일의 요일", () => {
    const r = parseQuickInput("매주 회의", now);
    expect(r.recurrence).toEqual({
      type: "weekly",
      weekdays: [now.getDay()],
      endType: "indefinite",
      endDate: null,
    });
    const r2 = parseQuickInput("모레 매주 회의", now);
    expect(r2.recurrence?.weekdays).toEqual([at(now, 2).getDay()]);
    expect(r2.startAt).toEqual(at(now, 2));
  });

  it("매달(일 없음) → 시작일의 일, weekdays 없음", () => {
    const r = parseQuickInput("매달 회의", now);
    expect(r.recurrence).toEqual({ type: "monthly", endType: "indefinite", endDate: null });
    expect(r.startAt).toEqual(at(now, 0));
  });

  it("매달 N일 → startAt은 오늘 이후 첫 N일", () => {
    const target = at(now, 3);
    const n = target.getDate();
    const r = parseQuickInput(`매달 ${n}일 정산`, now);
    expect(r.recurrence).toEqual({ type: "monthly", endType: "indefinite", endDate: null });
    expect(r.startAt!.getDate()).toBe(n);
    expect(r.startAt! >= at(now, 0)).toBe(true);
    expect(r.startAt! <= target).toBe(true);
  });

  it("매달 N일이 오늘보다 앞선 일이면 다음 달", () => {
    const now15 = makeNow({ day: 15, hour: 12 });
    const r = parseQuickInput("매달 10일 정산", now15);
    expect(r.startAt).toEqual(new Date(now15.getFullYear(), now15.getMonth() + 1, 10));
  });
});
