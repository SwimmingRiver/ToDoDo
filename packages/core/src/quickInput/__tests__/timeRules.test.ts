import { describe, expect, it } from "vitest";
import { createParser } from "../engine";
import { timeRules, to24Hour } from "../timeRules";
import { formatTimeLabel } from "../labels";
import { makeNow } from "./testNow";

const parse = createParser(timeRules);
const now = makeNow({ hour: 10 });
// resolve는 Task 5에서 구현되므로, 토큰 위치로 규칙 일치의 값을 읽는다.
const timeOf = (text: string) => {
  const t = parse(text, now).tokens[0];
  if (!t) return null;
  const m = timeRules
    .flatMap((r) => r.find(text, now))
    .find((x) => x.start === t.start && x.end === t.end);
  return m && m.value.kind === "time" ? m.value : null;
};
const hm = (text: string) => {
  const v = timeOf(text);
  return v ? [v.hour, v.minute] : null;
};
const noMatch = (text: string) => parse(text, now).tokens.length === 0;

describe("formatTimeLabel", () => {
  it("12시간제 라벨", () => {
    expect(formatTimeLabel(15, 0)).toBe("오후 3:00");
    expect(formatTimeLabel(9, 30)).toBe("오전 9:30");
    expect(formatTimeLabel(12, 5)).toBe("오후 12:05");
    expect(formatTimeLabel(0, 30)).toBe("오전 12:30");
  });
});

describe("to24Hour", () => {
  it("접두어별 정규화", () => {
    expect(to24Hour("오후", 3)).toBe(15);
    expect(to24Hour("오후", 12)).toBe(12);
    expect(to24Hour("오전", 9)).toBe(9);
    expect(to24Hour("오전", 12)).toBeNull();
    expect(to24Hour("밤", 11)).toBe(23);
    expect(to24Hour("밤", 12)).toBeNull();
    for (const [h, e] of [[1, 13], [6, 18], [7, 7], [10, 10], [11, 11], [12, 12]])
      expect(to24Hour("낮", h)).toBe(e);
    for (const [h, e] of [[1, 1], [2, 2], [5, 5], [6, 18], [9, 21], [11, 23]])
      expect(to24Hour("밤", h)).toBe(e);
    expect(to24Hour("오후", 0)).toBeNull();
    expect(to24Hour("오후", 13)).toBeNull();
    expect(to24Hour(undefined, 3)).toBe(15);
    expect(to24Hour(undefined, 9)).toBe(9);
    expect(to24Hour(undefined, 12)).toBe(12);
    expect(to24Hour(undefined, 0)).toBeNull();
    expect(to24Hour(undefined, 25)).toBeNull();
  });
});

describe("접두어 + 시", () => {
  it.each([
    ["오후 3시", [15, 0]],
    ["오전 9시 30분", [9, 30]],
    ["저녁 7시 반", [19, 30]],
    ["새벽 5시", [5, 0]],
    ["밤 11시", [23, 0]],
    ["아침 8시", [8, 0]],
    ["낮 1시", [13, 0]],
    ["낮 12시", [12, 0]],
    ["낮 6시", [18, 0]],
    ["낮 7시", [7, 0]],
    ["낮 10시", [10, 0]],
    ["낮 11시", [11, 0]],
    ["밤 1시", [1, 0]],
    ["밤 2시", [2, 0]],
    ["밤 5시", [5, 0]],
    ["밤 6시", [18, 0]],
    ["밤 9시", [21, 0]],
    ["오후3시", [15, 0]],
  ])("%s", (text, expected) => {
    expect(hm(`${text} 회의`)).toEqual(expected);
    const r = parse(`${text} 회의`, now);
    expect(r.title).toBe("회의");
    expect(r.tokens[0].kind).toBe("time");
    expect(r.tokens[0].label).toBe(formatTimeLabel(expected[0], expected[1]));
  });
});

describe("접두어 없음 / 24시간제", () => {
  it.each([
    ["3시", [15, 0]],
    ["9시", [9, 0]],
    ["12시", [12, 0]],
    ["15시", [15, 0]],
    ["15:30", [15, 30]],
    ["9:05", [9, 5]],
    // H:MM: 0 없이 쓴 1~6시는 접두어 없는 N시처럼 오후, 앞자리 0이면 24시간제 그대로
    ["3:30", [15, 30]],
    ["1:05", [13, 5]],
    ["6:45", [18, 45]],
    ["03:30", [3, 30]],
    ["06:00", [6, 0]],
    ["7:30", [7, 30]],
    ["12:30", [12, 30]],
    ["0:30", [0, 30]],
    ["정오", [12, 0]],
    ["3시 30분", [15, 30]],
  ])("%s", (text, expected) => {
    expect(hm(`${text} 회의`)).toEqual(expected);
  });
});

describe("까지 / 에", () => {
  it("까지는 until로 흡수", () => {
    const r = parse("오후 3시까지 보고서", now);
    expect(r.title).toBe("보고서");
    expect(timeOf("오후 3시까지 보고서")).toMatchObject({ hour: 15, until: true });
    expect(timeOf("15:30까지 보고서")).toMatchObject({ hour: 15, minute: 30, until: true });
  });
  it("에는 흡수, until 아님", () => {
    const r = parse("3시에 회의", now);
    expect(r.title).toBe("회의");
    expect(timeOf("3시에 회의")).toMatchObject({ hour: 15, until: false });
  });
  it("시 반 뒤에 다른 글이 붙으면 시만 인식", () => {
    expect(hm("3시 반드시 제출")).toEqual([15, 0]);
  });
});

describe("인식하지 않음", () => {
  it.each([
    "자정 회의",
    "0시 회의",
    "오전 12시 회의",
    "밤 12시 회의",
    "25시 회의",
    "10시 70분 회의",
    "5시간 작업",
    "시간표 정리",
    "3시30 회의",
    "24:00 회의",
    "0:00 회의",
    "00:00 회의",
    "25:00 회의",
    "10:70 회의",
    "1:1 회의",
    "13시간",
  ])("%s", (text) => {
    expect(noMatch(text)).toBe(true);
  });
  it("한글 조합 중간 상태는 throw 없이 일치 없음", () => {
    for (const t of ["오후 3", "오후 3ㅅ", "오후", "오", "3ㅅ", "정"]) {
      expect(() => parse(t, now)).not.toThrow();
      expect(noMatch(t)).toBe(true);
    }
  });
  it("같은 종류 중복은 첫 일치만 칩", () => {
    const r = parse("3시 5시 회의", now);
    expect(r.tokens).toHaveLength(1);
    expect(r.title).toBe("5시 회의");
  });
});
