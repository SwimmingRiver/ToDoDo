import { describe, it, expect } from "vitest";
import {
  REMINDER_SITUATION_LINES,
  buildReminderMessage,
  classifyReminderSituation,
  pickReminderLine,
  type SituationInput,
} from "../message";
import { REMINDER_OFFSETS, reminderBody } from "../index";

const DAY = 24 * 60 * 60_000;
const BASE = Date.parse("2026-10-01T09:00:00.000Z");
const iso = (days: number) => new Date(BASE + days * DAY).toISOString();

const input = (overrides: Partial<SituationInput> = {}): SituationInput => ({
  status: "todo",
  dueAt: iso(0),
  fireAt: BASE,
  startAt: null,
  createdAt: null,
  children: null,
  ...overrides,
});

describe("classifyReminderSituation", () => {
  it("하위 할 일이 모두 끝났으면 상태와 무관하게 almostDone", () => {
    expect(classifyReminderSituation(input({ children: { total: 3, done: 3 } })).situation).toBe("almostDone");
  });

  it("완료 비율 0.7은 almostDone, 0.6은 아님", () => {
    expect(classifyReminderSituation(input({ children: { total: 10, done: 7 } })).situation).toBe("almostDone");
    expect(classifyReminderSituation(input({ children: { total: 10, done: 6 } })).situation).toBe("notStarted");
  });

  it("하위 할 일이 1개뿐이면 almostDone이 아니다", () => {
    expect(classifyReminderSituation(input({ children: { total: 1, done: 1 } })).situation).toBe("notStarted");
  });

  it("진행도를 모르고 시작 전이면 notStarted", () => {
    expect(classifyReminderSituation(input()).situation).toBe("notStarted");
  });

  it("진행 중이고 시작일부터 10일이면 inProgressLong", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: iso(-10) }))).toEqual({
      situation: "inProgressLong",
      days: 10,
    });
  });

  it("시작일이 없으면 생성일로 기간을 잰다", () => {
    expect(classifyReminderSituation(input({ status: "doing", createdAt: iso(-7) }))).toEqual({
      situation: "inProgressLong",
      days: 7,
    });
  });

  it("기간 6일이면 inProgress", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: iso(-6) }))).toEqual({
      situation: "inProgress",
      days: 6,
    });
  });

  it("반복 회차(startAt = dueAt)는 기간 0일이라 inProgress", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: iso(0) }))).toEqual({
      situation: "inProgress",
      days: 0,
    });
  });

  it("시작일이 마감보다 뒤면 기간을 모르는 것으로 본다", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: iso(3) }))).toEqual({
      situation: "inProgress",
      days: null,
    });
  });

  it("날짜가 없거나 이상하면 기간을 모르는 것으로 본다", () => {
    expect(classifyReminderSituation(input({ status: "doing" }))).toEqual({ situation: "inProgress", days: null });
    expect(classifyReminderSituation(input({ status: "doing", startAt: "not-a-date" }))).toEqual({
      situation: "inProgress",
      days: null,
    });
  });

  it("기간은 시작부터 알림이 울리는 시각까지 잰다(하루 전 알림이면 하루 적다)", () => {
    expect(
      classifyReminderSituation(input({ status: "doing", startAt: iso(-10), fireAt: BASE - DAY })),
    ).toEqual({ situation: "inProgressLong", days: 9 });
  });

  it("알림 시각이 시작보다 앞이면 기간을 모르는 것으로 본다", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: iso(-1), fireAt: BASE - 2 * DAY }))).toEqual({
      situation: "inProgress",
      days: null,
    });
  });

  it("startAt이 빈 문자열이면 생성일로 잰다", () => {
    expect(classifyReminderSituation(input({ status: "doing", startAt: "", createdAt: iso(-8) }))).toEqual({
      situation: "inProgressLong",
      days: 8,
    });
  });

  it("알 수 없는 상태는 none", () => {
    expect(classifyReminderSituation(input({ status: "weird" })).situation).toBe("none");
  });
});

describe("pickReminderLine", () => {
  it("후보가 없으면 null(알림 자체는 시점 문구로 나가야 한다)", () => {
    expect(pickReminderLine([], "t1:1")).toBeNull();
  });

  it("후보가 있으면 그중 하나", () => {
    expect(["a", "b"]).toContain(pickReminderLine(["a", "b"], "t1:1"));
  });
});

describe("buildReminderMessage", () => {
  it("none이면 기존 시점 문구만", () => {
    expect(buildReminderMessage({ situation: "none", days: null, offset: 30, seed: "t1:1" })).toBe("30분 후 마감이에요");
  });

  it("상황 문구 뒤에 시점 문구를 붙인다", () => {
    const body = buildReminderMessage({ situation: "almostDone", days: null, offset: 30, seed: "t1:1" });
    expect(REMINDER_SITUATION_LINES.almostDone.some((line) => body === `${line} 30분 후 마감이에요`)).toBe(true);
  });

  it("{days}를 기간으로 바꾼다", () => {
    for (let i = 0; i < 10; i++) {
      const body = buildReminderMessage({ situation: "inProgressLong", days: 10, offset: 60, seed: `t${i}:1` });
      expect(body).toContain("10일");
      expect(body).not.toContain("{");
    }
  });

  it("정각 알림의 시작 전 문구는 \"이거 잊으신 건 아니죠?\"만 쓴다", () => {
    for (let i = 0; i < 30; i++) {
      expect(buildReminderMessage({ situation: "notStarted", days: null, offset: 0, seed: `t${i}:1` })).toBe(
        "이거 잊으신 건 아니죠? 지금 마감이에요",
      );
    }
  });

  it("하루 전 알림에는 \"오늘 끝내 봐요!\" 문구를 쓰지 않는다", () => {
    for (let i = 0; i < 30; i++) {
      const body = buildReminderMessage({ situation: "inProgressLong", days: 10, offset: 1440, seed: `t${i}:1` });
      expect(body).not.toContain("오늘 끝내 봐요");
    }
  });

  it("모든 상황·시점 조합에서 문구가 비지 않는다", () => {
    for (const situation of Object.keys(REMINDER_SITUATION_LINES) as (keyof typeof REMINDER_SITUATION_LINES)[]) {
      for (const offset of REMINDER_OFFSETS) {
        const body = buildReminderMessage({ situation, days: 10, offset, seed: "t1:1" });
        expect(body).not.toContain("undefined");
        expect(body.length).toBeGreaterThan(reminderBody(offset).length + 1);
      }
    }
  });

  it("다른 시점에서는 빠진 후보도 여전히 쓴다", () => {
    const bodies = new Set(
      Array.from({ length: 30 }, (_, i) => buildReminderMessage({ situation: "notStarted", days: null, offset: 30, seed: `t${i}:1` })),
    );
    expect([...bodies].some((b) => b.includes("시작해 볼까요?"))).toBe(true);
  });

  it("같은 seed면 같은 문구, seed가 다르면 여러 문구가 고루 나온다", () => {
    const args = { situation: "notStarted" as const, days: null, offset: 30 as const };
    expect(buildReminderMessage({ ...args, seed: "t1:1" })).toBe(buildReminderMessage({ ...args, seed: "t1:1" }));
    const bodies = new Set(Array.from({ length: 20 }, (_, i) => buildReminderMessage({ ...args, seed: `t${i}:1` })));
    expect(bodies.size).toBeGreaterThanOrEqual(2);
  });
});
