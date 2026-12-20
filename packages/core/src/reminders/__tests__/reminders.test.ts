import { describe, it, expect } from "vitest";
import {
  DEFAULT_REMINDER_SETTING,
  isReminderSetting,
  resolveReminderOffset,
  computeFireAt,
  reminderHistoryLabel,
  reminderSettingLabel,
  REMINDER_SETTING_OPTIONS,
  toReminderChoice,
  parseReminderSetting,
  formatTimeAgo,
  buildReminderFingerprint,
  customToOffset,
  offsetToCustom,
  resolveReminderChoice,
  CUSTOM_REMINDER_ERROR,
  DEFAULT_CUSTOM_REMINDER,
  isReminderAlreadyPassed,
} from "..";

describe("isReminderSetting", () => {
  it("허용 숫자와 off만 통과한다", () => {
    for (const v of [0, 10, 30, 60, 1440, "off"]) expect(isReminderSetting(v)).toBe(true);
    for (const v of [10081, -1, "30", null, undefined, "default", 30.5]) {
      expect(isReminderSetting(v)).toBe(false);
    }
  });
});

describe("resolveReminderOffset", () => {
  it("할 일 값이 없거나 null이면 사용자 기본값을 쓴다", () => {
    expect(resolveReminderOffset(undefined, 60)).toBe(60);
    expect(resolveReminderOffset(null, 10)).toBe(10);
  });

  it("사용자 기본값이 없거나 이상하면 30분", () => {
    expect(DEFAULT_REMINDER_SETTING).toBe(30);
    expect(resolveReminderOffset(undefined, undefined)).toBe(30);
    expect(resolveReminderOffset(undefined, "garbage")).toBe(30);
  });

  it("할 일별 재지정이 기본값보다 우선한다", () => {
    expect(resolveReminderOffset(1440, 30)).toBe(1440);
    expect(resolveReminderOffset(0, 30)).toBe(0);
  });

  it("할 일이 off면 null", () => {
    expect(resolveReminderOffset("off", 30)).toBeNull();
  });

  // Review Focus 1: 설정의 "알림 없음"은 전체를 끈다.
  it("사용자 기본값이 off면 할 일별 재지정이 있어도 null", () => {
    expect(resolveReminderOffset(30, "off")).toBeNull();
    expect(resolveReminderOffset(undefined, "off")).toBeNull();
  });

  it("할 일 값이 이상하면 기본값으로 취급한다", () => {
    expect(resolveReminderOffset(20000, 60)).toBe(60);
    expect(resolveReminderOffset(7, 60)).toBe(7);
  });
});

describe("computeFireAt", () => {
  it("마감에서 오프셋만큼 뺀 epoch ms", () => {
    expect(computeFireAt("2026-10-01T09:00:00.000Z", 30)).toBe(Date.parse("2026-10-01T08:30:00.000Z"));
    expect(computeFireAt("2026-10-01T09:00:00.000Z", 1440)).toBe(Date.parse("2026-09-30T09:00:00.000Z"));
  });

  it("파싱할 수 없으면 NaN", () => {
    expect(computeFireAt("not-a-date", 0)).toBeNaN();
  });
});

describe("문구", () => {
  it("reminderHistoryLabel", () => {
    expect(reminderHistoryLabel(0)).toBe("정각 알림");
    expect(reminderHistoryLabel(10)).toBe("10분 전 알림");
    expect(reminderHistoryLabel(30)).toBe("30분 전 알림");
    expect(reminderHistoryLabel(60)).toBe("1시간 전 알림");
    expect(reminderHistoryLabel(1440)).toBe("하루 전 알림");
  });

  it("reminderSettingLabel", () => {
    expect(reminderSettingLabel("off")).toBe("알림 없음");
    expect(reminderSettingLabel(0)).toBe("정각");
    expect(reminderSettingLabel(10)).toBe("10분 전");
    expect(reminderSettingLabel(30)).toBe("30분 전");
    expect(reminderSettingLabel(60)).toBe("1시간 전");
    expect(reminderSettingLabel(1440)).toBe("하루 전");
  });
});

describe("reminderChoice", () => {
  it("옵션은 알림 없음 + 오프셋 5개", () => {
    expect(REMINDER_SETTING_OPTIONS).toEqual([
      { value: "off", label: "알림 없음" },
      { value: "0", label: "정각" },
      { value: "10", label: "10분 전" },
      { value: "30", label: "30분 전" },
      { value: "60", label: "1시간 전" },
      { value: "1440", label: "하루 전" },
    ]);
  });

  it("toReminderChoice: 없음/null/이상한 값은 default", () => {
    expect(toReminderChoice(undefined)).toBe("default");
    expect(toReminderChoice(null)).toBe("default");
    expect(toReminderChoice(20000)).toBe("default");
    expect(toReminderChoice("off")).toBe("off");
    expect(toReminderChoice(60)).toBe("60");
  });

  it("parseReminderSetting: default와 이상한 값은 null", () => {
    expect(parseReminderSetting("default")).toBeNull();
    expect(parseReminderSetting(undefined)).toBeNull();
    expect(parseReminderSetting("")).toBeNull();
    expect(parseReminderSetting("10081")).toBeNull();
    expect(parseReminderSetting("abc")).toBeNull();
    expect(parseReminderSetting("120")).toBe(120);
    expect(parseReminderSetting("off")).toBe("off");
    expect(parseReminderSetting("0")).toBe(0);
    expect(parseReminderSetting("1440")).toBe(1440);
  });
});

describe("formatTimeAgo", () => {
  const NOW = 1_000_000_000_000;
  const MIN = 60_000;
  it.each([
    [30 * 1000, "방금"],
    [-5 * 1000, "방금"],
    [MIN, "1분 전"],
    [59 * MIN, "59분 전"],
    [60 * MIN, "1시간 전"],
    [23 * 60 * MIN, "23시간 전"],
    [24 * 60 * MIN, "1일 전"],
    [7 * 24 * 60 * MIN, "7일 전"],
  ])("%d ms 전 → %s", (ago, text) => {
    expect(formatTimeAgo(NOW - ago, NOW)).toBe(text);
  });
});

describe("buildReminderFingerprint", () => {
  const todo = (o: Record<string, unknown> = {}) => ({
    id: "t1",
    dueAt: "2026-10-01T09:00:00.000Z" as string | null,
    status: "todo",
    archived: false,
    ...o,
  });

  it("ignores todos without dueAt", () => {
    expect(buildReminderFingerprint([todo(), todo({ id: "t2", dueAt: null })])).toBe(
      buildReminderFingerprint([todo()]),
    );
  });

  it("dueAt·status·archived가 바뀌면 달라진다", () => {
    const base = buildReminderFingerprint([todo()]);
    for (const change of [{ dueAt: "2026-10-02T09:00:00.000Z" }, { status: "done" }, { archived: true }]) {
      expect(buildReminderFingerprint([todo(change)])).not.toBe(base);
    }
  });

  it("changes when only reminderOffsetMinutes changes", () => {
    const a = buildReminderFingerprint([todo({ reminderOffsetMinutes: 30 })]);
    const b = buildReminderFingerprint([todo({ reminderOffsetMinutes: "off" })]);
    expect(a).not.toBe(b);
    expect(a).not.toBe(buildReminderFingerprint([todo()]));
  });

  it("order independent", () => {
    const x = todo({ id: "a" });
    const y = todo({ id: "b" });
    expect(buildReminderFingerprint([x, y])).toBe(buildReminderFingerprint([y, x]));
  });
});

describe("직접 입력 범위", () => {
  it("isReminderSetting은 0~10080 정수와 off만 허용한다", () => {
    expect(isReminderSetting(120)).toBe(true);
    expect(isReminderSetting(10080)).toBe(true);
    expect(isReminderSetting(10081)).toBe(false);
    expect(isReminderSetting(1.5)).toBe(false);
    expect(isReminderSetting(-1)).toBe(false);
  });
  it("customToOffset: trim·정수만, 분 환산 1~10080", () => {
    expect(customToOffset({ amount: "2", unit: "hour" })).toBe(120);
    expect(customToOffset({ amount: " 3 ", unit: "day" })).toBe(4320);
    expect(customToOffset({ amount: "007", unit: "minute" })).toBe(7);
    expect(customToOffset({ amount: "7", unit: "day" })).toBe(10080);
    for (const amount of ["", "0", "1.5", "-3", "abc"]) expect(customToOffset({ amount, unit: "minute" })).toBeNull();
    expect(customToOffset({ amount: "8", unit: "day" })).toBeNull();
    expect(customToOffset({ amount: "169", unit: "hour" })).toBeNull();
  });
  it("offsetToCustom은 나눠떨어지는 가장 큰 단위를 쓴다", () => {
    expect(offsetToCustom(2880)).toEqual({ amount: "2", unit: "day" });
    expect(offsetToCustom(120)).toEqual({ amount: "2", unit: "hour" });
    expect(offsetToCustom(90)).toEqual({ amount: "90", unit: "minute" });
  });
  it("toReminderChoice: 프리셋은 그대로, 비프리셋은 custom", () => {
    expect(toReminderChoice(1440)).toBe("1440");
    expect(toReminderChoice(2880)).toBe("custom");
    expect(toReminderChoice(20000)).toBe("default");
  });
  it("라벨·본문: 프리셋은 기존 그대로, 비프리셋은 단위 문구", () => {
    expect(reminderSettingLabel(1440)).toBe("하루 전");
    expect(reminderHistoryLabel(1440)).toBe("하루 전 알림");
    expect(reminderSettingLabel(120)).toBe("2시간 전");
    expect(reminderHistoryLabel(2880)).toBe("2일 전 알림");
    expect(reminderHistoryLabel(90)).toBe("90분 전 알림");
  });
  it("resolveReminderChoice", () => {
    expect(resolveReminderChoice("custom", { amount: "2", unit: "hour" })).toEqual({ ok: true, value: 120 });
    expect(resolveReminderChoice("custom", { amount: "", unit: "hour" })).toEqual({ ok: false, error: CUSTOM_REMINDER_ERROR });
    expect(resolveReminderChoice("30", { amount: "junk", unit: "day" })).toEqual({ ok: true, value: 30 });
    expect(resolveReminderChoice("default", DEFAULT_CUSTOM_REMINDER)).toEqual({ ok: true, value: null });
  });
});

describe("isReminderAlreadyPassed", () => {
  const NOW = Date.UTC(2030, 0, 10, 12);
  const inDays = (d: number) => new Date(NOW + d * 24 * 60 * 60_000).toISOString();
  it("마감은 남았는데 알림 시각이 이미 지났으면 true", () => {
    expect(isReminderAlreadyPassed(inDays(2), 4320, NOW)).toBe(true);
  });
  it("알림 시각이 아직 남았으면 false", () => {
    expect(isReminderAlreadyPassed(inDays(2), 1440, NOW)).toBe(false);
  });
  it("마감이 이미 지났거나 없거나, 알림이 off·기본값이면 false", () => {
    expect(isReminderAlreadyPassed(inDays(-1), 10, NOW)).toBe(false);
    expect(isReminderAlreadyPassed(null, 4320, NOW)).toBe(false);
    expect(isReminderAlreadyPassed(inDays(2), "off", NOW)).toBe(false);
    expect(isReminderAlreadyPassed(inDays(2), null, NOW)).toBe(false);
  });
});
