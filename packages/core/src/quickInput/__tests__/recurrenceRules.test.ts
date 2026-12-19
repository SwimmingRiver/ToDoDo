import { describe, expect, it } from "vitest";
import { createParser } from "../engine";
import { dateRules } from "../dateRules";
import { recurrenceRules } from "../recurrenceRules";
import { formatRecurrenceLabel } from "../labels";
import { parseQuickInput } from "../index";
import { makeNow } from "./testNow";

const parse = createParser(recurrenceRules);
const now = makeNow({ hour: 12 });
const valueOf = (text: string) => {
  const t = parse(text, now).tokens[0];
  if (!t) return null;
  const m = recurrenceRules
    .flatMap((r) => r.find(text, now))
    .find((x) => x.start === t.start && x.end === t.end);
  return m && m.value.kind === "recurrence" ? { ...m.value, label: t.label, slice: text.slice(t.start, t.end) } : null;
};
const noMatch = (text: string) => parse(text, now).tokens.length === 0;

describe("formatRecurrenceLabel", () => {
  it("라벨 형식", () => {
    expect(formatRecurrenceLabel({ type: "daily" })).toBe("매일");
    expect(formatRecurrenceLabel({ type: "weekly", weekdays: [1] })).toBe("매주 월요일");
    expect(formatRecurrenceLabel({ type: "weekly", weekdays: [1, 3, 5] })).toBe("매주 월·수·금");
    expect(formatRecurrenceLabel({ type: "weekly", weekdays: [1, 2, 3, 4, 5], word: "평일" })).toBe("평일마다");
    expect(formatRecurrenceLabel({ type: "weekly", weekdays: [0, 6], word: "주말" })).toBe("주말마다");
    expect(formatRecurrenceLabel({ type: "monthly", monthDay: 15 })).toBe("매달 15일");
    expect(formatRecurrenceLabel({ type: "weekly" })).toBe("매주");
    expect(formatRecurrenceLabel({ type: "monthly" })).toBe("매달");
  });
});

describe("매일", () => {
  it("daily", () => {
    const r = parse("매일 운동", now);
    expect(r.title).toBe("운동");
    expect(valueOf("매일 운동")).toMatchObject({ type: "daily", label: "매일" });
  });
  it("뒤가 한글이면 인식 안 함", () => {
    expect(noMatch("매일같이 운동")).toBe(true);
  });
});

describe("매주", () => {
  it.each([
    ["매주 월 회의", [1], "매주 월요일"],
    ["매주 월요일 회의", [1], "매주 월요일"],
    ["매주 월수금 운동", [1, 3, 5], "매주 월·수·금"],
    ["매주 월, 수 운동", [1, 3], "매주 월·수"],
    ["매주 일 회의", [0], "매주 일요일"],
    ["매주 일요일 회의", [0], "매주 일요일"],
    ["매주월요일 회의", [1], "매주 월요일"],
  ])("%s", (text, days, label) => {
    expect(valueOf(text)).toMatchObject({ type: "weekly", weekdays: days, label });
  });
  it("시간 앞에서 끝난다", () => {
    expect(valueOf("매주 월 9시 회의")!.slice).toBe("매주 월");
  });
  it("요일 없으면 needsAnchor weekday", () => {
    expect(valueOf("매주 정리")).toMatchObject({ type: "weekly", needsAnchor: "weekday", label: "매주" });
    // 제목이 비면 엔진이 칩을 내지 않으므로 규칙 단위로 확인한다
    const raw = recurrenceRules.flatMap((r) => r.find("매주", now));
    expect(raw).toHaveLength(1);
    expect(raw[0].value).toMatchObject({ needsAnchor: "weekday" });
  });
  it("요일 글자 하나로 시작하는 일반 단어는 빈 '매주'(요일은 시작일 기준)", () => {
    expect(valueOf("매주 금월급 정산")).toMatchObject({ needsAnchor: "weekday", slice: "매주" });
    expect(parse("매주 금월급 정산", now).title).toBe("금월급 정산");
    expect(valueOf("매주 수영")).toMatchObject({ needsAnchor: "weekday", slice: "매주" });
  });
  it("'요일'까지 쓴 요일이나 요일 목록 뒤에 한글이 붙으면 일치 없음", () => {
    expect(noMatch("매주 월요일엔 회의")).toBe(true);
    expect(noMatch("매주 월수금은 회의")).toBe(true);
  });
  it("요일 뒤 '마다' 흡수", () => {
    expect(valueOf("매주 월요일마다 회의")).toMatchObject({ type: "weekly", weekdays: [1], slice: "매주 월요일마다" });
  });
});

describe("평일/주말", () => {
  it.each([
    ["평일마다 운동", [1, 2, 3, 4, 5], "평일마다"],
    ["평일 운동", [1, 2, 3, 4, 5], "평일마다"],
    ["주말마다 청소", [0, 6], "주말마다"],
    ["주말 청소", [0, 6], "주말마다"],
    ["청소 주말", [0, 6], "주말마다"],
  ])("%s", (text, days, label) => {
    expect(valueOf(text)).toMatchObject({ type: "weekly", weekdays: days, label });
  });
  it("이번/다음/지난/저번 (주) 뒤의 주말·평일은 인식 안 함", () => {
    for (const t of ["이번 주말 대청소", "다음 주말 여행", "이번주 주말 장보기", "이번 주 주말", "지난 주말 정리", "저번 주 평일 출장"]) {
      expect(noMatch(t)).toBe(true);
    }
  });
  it("조사가 이어지면 인식 안 함", () => {
    expect(noMatch("평일에 쉬기")).toBe(true);
    expect(noMatch("주말여행 준비")).toBe(true);
  });
});

describe("매달", () => {
  it.each(["매달 15일 정산", "매월 15일 정산"])("%s", (text) => {
    expect(valueOf(text)).toMatchObject({ type: "monthly", monthDay: 15, label: "매달 15일" });
  });
  it("일 없으면 needsAnchor monthDay", () => {
    expect(valueOf("매달 정산")).toMatchObject({ type: "monthly", needsAnchor: "monthDay", label: "매달" });
    const raw = recurrenceRules.flatMap((r) => r.find("매월", now));
    expect(raw).toHaveLength(1);
    expect(raw[0].value).toMatchObject({ needsAnchor: "monthDay" });
  });
  it("범위 밖 일은 일 값으로 보지 않는다", () => {
    expect(valueOf("매달 32일 정산")).toBeNull();
    expect(valueOf("매달 0일 정산")).toBeNull();
    expect(valueOf("매달 100일 기념")).toBeNull();
    expect(valueOf("매달 말일 정산")).toBeNull();
  });
});

describe("인식하지 않는 표현", () => {
  it.each(["격주 화요일 회의", "2일마다 약 먹기", "3일 뒤 회의", "32일 정산", "매일같이", "월급 정산"])(
    "%s",
    (text) => {
      expect(noMatch(text)).toBe(true);
    },
  );
});

describe("실제 파서 통합", () => {
  it("'매주 금요일'이 날짜 규칙의 '금요일'을 이긴다", () => {
    expect(dateRules.length).toBeGreaterThan(0);
    const r = parseQuickInput("매주 금요일 회의", now);
    expect(r.tokens).toHaveLength(1);
    expect(r.tokens[0]).toMatchObject({ kind: "recurrence", label: "매주 금요일" });
    expect(r.title).toBe("회의");
  });
});
