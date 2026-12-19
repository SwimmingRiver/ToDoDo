import { describe, it, expect } from "vitest";
import {
  REMINDER_CUSTOM_TIMING_LINES,
  REMINDER_ROUTINE_TIMING_LINES,
  REMINDER_SITUATION_LINES,
  REMINDER_TIMING_LINES,
  buildReminderMessage,
  classifyReminderSituation,
  pickReminderLine,
  type SituationInput,
} from "../message";
import { REMINDER_OFFSETS } from "../index";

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
  it("확정 문구 그대로다", () => {
    expect(REMINDER_TIMING_LINES).toEqual({
      1440: ["마감은 내일 이 시간이에요. 아직 여유 있어요.", "내일 이 시간이 마감이에요. 오늘 조금만 해 둘까요?"],
      60: ["1시간 남았어요. 지금 시작하면 넉넉해요.", "마감까지 1시간이에요. 딱 좋은 때예요."],
      30: ["30분 남았어요. 저도 떨려요. 같이 끝내요.", "마감까지 30분이에요. 같이 끝내요."],
      10: ["10분 남았어요! 제 날개가 떨려요.", "마감 10분 전이에요. 마지막 체크해요."],
      0: ["지금 마감이에요! 저도 떨려요.", "마감 시간이에요. 같이 확인해요."],
    });
    expect(REMINDER_SITUATION_LINES).toEqual({
      almostDone: ["거의 다 했어요.", "마지막 한 걸음만 남았어요.", "체크 직전이에요."],
      inProgress: ["잘하고 있어요. 혹시 몰라서요.", "하고 있는 일이에요. 시간만 알려 드려요."],
      inProgressLong: ["{days}일 동안 함께한 일이에요.", "{days}일째 같이 붙잡고 있는 일이에요."],
      notStarted: ["아직 시작 전이에요. 살짝 알려 드려요.", "시작 전인 일이에요. 살짝 알려 드려요."],
    });
    expect(REMINDER_ROUTINE_TIMING_LINES).toEqual({
      1440: ["내일 이 시간이에요.", "내일도 같은 시간이에요."],
      60: ["1시간 뒤예요. 미리 챙겨 두면 편해요.", "1시간 남았어요. 천천히 준비해요."],
      30: ["30분 뒤예요. 슬슬 준비해요.", "30분 남았어요. 천천히 준비해요."],
      10: ["10분 뒤예요. 준비해 볼까요?", "10분 남았어요. 곧 시간이에요."],
      0: ["지금이에요. 저도 옆에 있을게요.", "시간이 됐어요. 하나씩 해요."],
    });
    expect(REMINDER_CUSTOM_TIMING_LINES).toEqual({
      deadline: ["{n} 남았어요. 같이 끝내요.", "마감까지 {n}이에요. 같이 끝내요."],
      routine: ["{n} 뒤예요. 천천히 준비해요.", "{n} 남았어요. 곧 시간이에요."],
    });
  });

  it("none이면 시점 문구만", () => {
    const body = buildReminderMessage({ situation: "none", days: null, offset: 30, seed: "t1:1" });
    expect(REMINDER_TIMING_LINES[30]).toContain(body);
  });

  it("상황 문구 뒤에 시점 문구를 붙인다", () => {
    const body = buildReminderMessage({ situation: "almostDone", days: null, offset: 30, seed: "t1:1" });
    const combos = REMINDER_SITUATION_LINES.almostDone.flatMap((s) => REMINDER_TIMING_LINES[30].map((t) => `${s} ${t}`));
    expect(combos).toContain(body);
  });

  it("{days}를 기간으로 바꾼다", () => {
    for (let i = 0; i < 10; i++) {
      const body = buildReminderMessage({ situation: "inProgressLong", days: 10, offset: 60, seed: `t${i}:1` });
      expect(body).toContain("10일");
      expect(body).not.toContain("{");
    }
  });

  it("시점 문구는 상황 문구와 따로 골라 두 후보가 모두 나온다", () => {
    for (const offset of REMINDER_OFFSETS) {
      const timings = new Set(
        Array.from({ length: 30 }, (_, i) => buildReminderMessage({ situation: "none", days: null, offset, seed: `t${i}:1` })),
      );
      expect(timings.size).toBe(2);
    }
    // 상황 문구가 같은 본문들 안에서도 시점 후보가 둘 다 나온다(같이 움직이면 조합 절반이 사라진다)
    const bodies = Array.from({ length: 60 }, (_, i) =>
      buildReminderMessage({ situation: "inProgress", days: null, offset: 30, seed: `t${i}:1` }),
    );
    const first = REMINDER_SITUATION_LINES.inProgress[0];
    expect(new Set(bodies.filter((b) => b.startsWith(first))).size).toBe(2);
  });

  it("\"지금 시작하면\" 시점 문구는 시작 전에만 붙는다", () => {
    for (const situation of ["almostDone", "inProgress", "inProgressLong"] as const) {
      for (let i = 0; i < 30; i++) {
        const body = buildReminderMessage({ situation, days: 10, offset: 60, seed: `t${i}:1` });
        expect(body).not.toContain("지금 시작하면");
      }
    }
    const bodies = Array.from({ length: 30 }, (_, i) =>
      buildReminderMessage({ situation: "notStarted", days: null, offset: 60, seed: `t${i}:1` }),
    );
    expect(bodies.some((b) => b.includes("지금 시작하면"))).toBe(true);
  });

  it("시작 전에는 \"마지막 체크\" 시점 문구를 붙이지 않는다", () => {
    for (let i = 0; i < 30; i++) {
      const body = buildReminderMessage({ situation: "notStarted", days: null, offset: 10, seed: `t${i}:1` });
      expect(body).not.toContain("마지막 체크");
    }
    const bodies = Array.from({ length: 30 }, (_, i) =>
      buildReminderMessage({ situation: "inProgress", days: null, offset: 10, seed: `t${i}:1` }),
    );
    expect(bodies.some((b) => b.includes("마지막 체크"))).toBe(true);
  });

  it("모든 조합이 60자 이하다", () => {
    for (const lines of Object.values(REMINDER_SITUATION_LINES)) {
      for (const offset of REMINDER_OFFSETS.filter((o) => o !== 0)) {
        for (const s of lines) {
          for (const t of REMINDER_TIMING_LINES[offset]) {
            expect(`${s.replace("{days}", "100")} ${t}`.length).toBeLessThanOrEqual(60);
          }
        }
      }
    }
  });

  it("모든 상황·시점 조합에서 문구가 비지 않고, 느낌표는 1개 이하다", () => {
    for (const situation of Object.keys(REMINDER_SITUATION_LINES) as (keyof typeof REMINDER_SITUATION_LINES)[]) {
      for (const offset of REMINDER_OFFSETS) {
        for (let i = 0; i < 20; i++) {
          const body = buildReminderMessage({ situation, days: 10, offset, seed: `t${i}:1` });
          expect(body).not.toContain("undefined");
          expect(body).not.toContain("{");
          // 제외 규칙을 적용해도 시점 후보가 남아 도도 문구로 끝난다
          expect(REMINDER_TIMING_LINES[offset].some((t) => body.endsWith(t))).toBe(true);
          expect((body.match(/!/g) ?? []).length).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("정각에는 상황 문구를 붙이지 않는다", () => {
    for (const situation of Object.keys(REMINDER_SITUATION_LINES) as (keyof typeof REMINDER_SITUATION_LINES)[]) {
      for (let i = 0; i < 20; i++) {
        const body = buildReminderMessage({ situation, days: 10, offset: 0, seed: `t${i}:1` });
        expect(REMINDER_TIMING_LINES[0]).toContain(body);
      }
    }
  });

  it("같은 seed면 같은 문구, seed가 다르면 여러 문구가 고루 나온다", () => {
    const args = { situation: "notStarted" as const, days: null, offset: 30 as const };
    expect(buildReminderMessage({ ...args, seed: "t1:1" })).toBe(buildReminderMessage({ ...args, seed: "t1:1" }));
    const bodies = new Set(Array.from({ length: 20 }, (_, i) => buildReminderMessage({ ...args, seed: `t${i}:1` })));
    expect(bodies.size).toBeGreaterThanOrEqual(2);
  });
});

describe("비프리셋 오프셋", () => {
  it("직접 입력 시점도 도도 문구로 남은 시간을 말한다", () => {
    const candidates = (n: string) => REMINDER_CUSTOM_TIMING_LINES.deadline.map((l) => l.replace("{n}", n));
    expect(candidates("2시간")).toContain(buildReminderMessage({ situation: "none", days: null, offset: 120, seed: "t" }));
    const body = buildReminderMessage({ situation: "notStarted", days: null, offset: 90, seed: "t" });
    expect(candidates("90분").some((t) => body.endsWith(` ${t}`))).toBe(true);
    expect(body).not.toContain("{");
  });

  it("직접 입력 후보가 둘 다 나온다", () => {
    const bodies = new Set(
      Array.from({ length: 30 }, (_, i) => buildReminderMessage({ situation: "none", days: null, offset: 2880, seed: `t${i}:1` })),
    );
    expect(bodies.size).toBe(2);
  });
});

describe("루틴형", () => {
  it("상황과 무관하게 루틴 시점 문구만 쓴다", () => {
    for (const situation of ["almostDone", "inProgressLong", "inProgress", "notStarted", "none"] as const) {
      for (const offset of REMINDER_OFFSETS) {
        const body = buildReminderMessage({ situation, days: 10, offset, seed: "t1:1", kind: "routine" });
        expect(REMINDER_ROUTINE_TIMING_LINES[offset]).toContain(body);
      }
    }
  });

  it("직접 입력도 루틴 문구다", () => {
    const body = buildReminderMessage({ situation: "notStarted", days: null, offset: 120, seed: "t", kind: "routine" });
    expect(["2시간 뒤예요. 천천히 준비해요.", "2시간 남았어요. 곧 시간이에요."]).toContain(body);
  });

  it("마감·떨림·진행도 말이 없고 느낌표도 없다", () => {
    const all = [
      ...Object.values(REMINDER_ROUTINE_TIMING_LINES).flat(),
      ...REMINDER_CUSTOM_TIMING_LINES.routine,
    ];
    for (const line of all) {
      expect(line).not.toMatch(/마감|떨려|거의 다|붙잡|못 끝|!/);
    }
  });

  it("후보 두 개가 모두 나온다", () => {
    for (const offset of REMINDER_OFFSETS) {
      const bodies = new Set(
        Array.from({ length: 30 }, (_, i) => buildReminderMessage({ situation: "none", days: null, offset, seed: `t${i}:1`, kind: "routine" })),
      );
      expect(bodies.size).toBe(2);
    }
  });
});
