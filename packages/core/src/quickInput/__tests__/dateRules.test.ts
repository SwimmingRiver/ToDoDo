import { describe, expect, it } from "vitest";
import { createParser } from "../engine";
import { dateRules } from "../dateRules";
import { formatDateLabel, relabelForRecurrence } from "../labels";
import { makeNow } from "./testNow";

const parse = createParser(dateRules);
const plus = (now: Date, n: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
// resolve는 Task 5에서 구현되므로, 토큰 위치로 규칙 일치의 date 값을 읽는다.
const dueOf = (text: string, now: Date) => {
  const t = parse(text, now).tokens[0];
  if (!t) return null;
  const m = dateRules
    .flatMap((r) => r.find(text, now))
    .find((x) => x.start === t.start && x.end === t.end);
  return m && m.value.kind === "date" ? m.value.date : null;
};
const noMatch = (text: string, now: Date) => parse(text, now).tokens.length === 0;

describe("relabelForRecurrence", () => {
  it("시간은 마감 접두 제거, 날짜는 마감 → 종료, 그 밖은 그대로", () => {
    expect(relabelForRecurrence("time", "마감 · 오후 3:00")).toBe("오후 3:00");
    expect(relabelForRecurrence("date", "마감 · 12월 31일 (목)")).toBe("종료 · 12월 31일 (목)");
    expect(relabelForRecurrence("date", "마감 · 내일 · 12월 20일 (일)")).toBe("종료 · 내일 · 12월 20일 (일)");
    expect(relabelForRecurrence("date", "12월 31일 (목)")).toBe("12월 31일 (목)");
    expect(relabelForRecurrence("time", "오후 3:00")).toBe("오후 3:00");
    expect(relabelForRecurrence("recurrence", "매일")).toBe("매일");
  });
});

describe("formatDateLabel", () => {
  it("상대어는 앞에 붙고 until이면 '마감 · '", () => {
    const d = new Date(2026, 11, 20); // 라벨 형식 검증용 고정 입력
    expect(formatDateLabel(d, "내일")).toBe("내일 · 12월 20일 (일)");
    expect(formatDateLabel(new Date(2026, 11, 25))).toBe("12월 25일 (금)");
    expect(formatDateLabel(d, "내일", true)).toBe("마감 · 내일 · 12월 20일 (일)");
    expect(formatDateLabel(d, undefined, true)).toBe("마감 · 12월 20일 (일)");
  });
});

describe("상대어", () => {
  const now = makeNow({ hour: 15 });
  it.each([["오늘", 0], ["내일", 1], ["모레", 2], ["글피", 3]])("%s → +%i", (w, n) => {
    const r = parse(`${w} 회의`, now);
    expect(r.title).toBe("회의");
    expect(r.tokens).toHaveLength(1);
    expect(r.tokens[0].kind).toBe("date");
    expect(r.tokens[0].label).toBe(formatDateLabel(plus(now, n), w));
    expect(dueOf(`${w} 회의`, now)).toEqual(plus(now, n));
  });
  it("까지는 until·구간 포함, 뒤 에도 흡수", () => {
    const r = parse("내일까지 보고서", now);
    expect(r.tokens[0].end - r.tokens[0].start).toBe("내일까지".length);
    expect(r.tokens[0].label).toBe(formatDateLabel(plus(now, 1), "내일", true));
    expect(dueOf("내일까지 보고서", now)).toEqual(plus(now, 1));
    const e = parse("내일에 회의", now);
    expect(e.title).toBe("회의");
    expect(e.tokens[0].end).toBe("내일에".length);
  });
  it("경계: 내일부터·내일에어컨은 일치 없음", () => {
    expect(noMatch("내일부터 운동", now)).toBe(true);
    expect(noMatch("내일에어컨 청소", now)).toBe(true);
  });
});

describe("N일 뒤/후", () => {
  const now = makeNow({ hour: 15 });
  it("3일 뒤·3일 후 → +3", () => {
    expect(dueOf("3일 뒤 회의", now)).toEqual(plus(now, 3));
    expect(dueOf("3일 후 회의", now)).toEqual(plus(now, 3));
  });
  it("0일·366일은 일치 없음", () => {
    expect(noMatch("0일 뒤 회의", now)).toBe(true);
    expect(noMatch("366일 뒤 회의", now)).toBe(true);
  });
  it("DST 전환 주에도 로컬 00:00", () => {
    const dst = makeNow({ month: 3, day: 8 });
    for (let n = 1; n <= 8; n++) {
      const d = dueOf(`${n}일 뒤 회의`, dst)!;
      expect([d.getHours(), d.getMinutes()]).toEqual([0, 0]);
      expect(d).toEqual(plus(dst, n));
    }
  });
  it("연말 넘김", () => {
    const eoy = makeNow({ month: 12, day: 30 });
    expect(dueOf("5일 뒤 회의", eoy)).toEqual(plus(eoy, 5));
  });
});

describe("요일", () => {
  it("오늘이 금요일이면 오늘, 아니면 가장 가까운 미래", () => {
    const fri = makeNow({ weekday: 5 });
    expect(dueOf("금요일 회의", fri)).toEqual(plus(fri, 0));
    const sat = makeNow({ weekday: 6 });
    expect(dueOf("금요일 회의", sat)).toEqual(plus(sat, 6));
    const mon = makeNow({ weekday: 1 });
    expect(dueOf("금요일 회의", mon)).toEqual(plus(mon, 4));
  });
  it("단일 글자 금은 일치 없음", () => {
    expect(noMatch("금 간 벽 수리", makeNow())).toBe(true);
  });
  it("뒤가 한글이면 일치 없음", () => {
    expect(noMatch("일요일정리", makeNow())).toBe(true);
  });
  it("요일 라벨은 상대어 없이", () => {
    const mon = makeNow({ weekday: 1 });
    expect(parse("금요일 회의", mon).tokens[0].label).toBe(formatDateLabel(plus(mon, 4)));
  });
});

describe("이번/다음 주 요일", () => {
  it("이번 주 월요일: 월요일 시작, 같은 주 안", () => {
    const mon = makeNow({ weekday: 1 });
    expect(dueOf("이번 주 월요일 회의", mon)).toEqual(plus(mon, 0));
    const wed = makeNow({ weekday: 3 });
    expect(dueOf("이번 주 금요일 회의", wed)).toEqual(plus(wed, 2));
    const sun = makeNow({ weekday: 0 });
    expect(dueOf("이번 주 일요일 회의", sun)).toEqual(plus(sun, 0));
  });
  it("지난주·지난 주·저번 주 뒤의 요일은 따로 잡지 않는다", () => {
    const wed = makeNow({ weekday: 3 });
    for (const t of ["지난주 금요일 회의록", "지난 주 금요일 회의록", "저번 주 금요일 회의록"]) {
      expect(noMatch(t, wed)).toBe(true);
    }
  });
  it("이미 지났으면 일치 없음", () => {
    expect(noMatch("이번 주 월요일 회의", makeNow({ weekday: 3 }))).toBe(true);
    expect(noMatch("이번 주 일요일 회의", makeNow({ weekday: 0 })) ).toBe(false);
  });
  it("다음 주 월요일", () => {
    const wed = makeNow({ weekday: 3 });
    expect(dueOf("다음 주 월요일 회의", wed)).toEqual(plus(wed, 5));
    const mon = makeNow({ weekday: 1 });
    expect(dueOf("다음 주 월요일 회의", mon)).toEqual(plus(mon, 7));
    const sun = makeNow({ weekday: 0 });
    expect(dueOf("다음 주 월요일 회의", sun)).toEqual(plus(sun, 1));
  });
});

describe("N월 N일", () => {
  it("올해, 이미 지났으면 내년", () => {
    const now = makeNow({ month: 6, day: 15 });
    const y = now.getFullYear();
    expect(dueOf("12월 24일 파티", now)).toEqual(new Date(y, 11, 24));
    expect(dueOf("3월 2일 파티", now)).toEqual(new Date(y + 1, 2, 2));
    expect(dueOf("6월 15일 파티", now)).toEqual(new Date(y, 5, 15));
  });
  it("앞에 연도가 붙거나 뒤에 뒤·후가 붙으면 일치 없음(N일 뒤 규칙도 잡지 않음)", () => {
    const now = makeNow({ month: 6, day: 15 });
    expect(noMatch(`${now.getFullYear() + 2}년 1월 5일 회의`, now)).toBe(true);
    expect(noMatch(`${now.getFullYear() + 2}년1월 5일 회의`, now)).toBe(true);
    expect(noMatch("12월 3일 뒤 회의", now)).toBe(true);
    expect(noMatch("12월 3일후 회의", now)).toBe(true);
  });
  it("없는 날짜는 일치 없음", () => {
    const now = makeNow({ month: 6, day: 15 });
    expect(noMatch("2월 30일 파티", now)).toBe(true);
    expect(noMatch("13월 1일 파티", now)).toBe(true);
  });
  it("2월 29일: 올해가 윤년일 때만, 연도 건너뛰기 없음", () => {
    const now = makeNow({ month: 1, day: 1 });
    const y = now.getFullYear();
    const leap = new Date(y, 1, 29).getMonth() === 1;
    const r = parse("2월 29일 파티", now);
    if (leap) expect(dueOf("2월 29일 파티", now)).toEqual(new Date(y, 1, 29));
    else expect(r.tokens).toHaveLength(0);
  });
});
