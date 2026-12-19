import { describe, it, expect } from "vitest";
import { parseQuickInput } from "../index";
import { makeNow } from "./testNow";

const WED = 3;
const dayAfter = (base: Date, n: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
const labels = (r: ReturnType<typeof parseQuickInput>) => r.tokens.map((t) => `${t.kind}:${t.label}`);
const kinds = (r: ReturnType<typeof parseQuickInput>) => r.tokens.map((t) => t.kind);

describe("parseQuickInput 통합", () => {
  const now = makeNow({ weekday: WED });

  it("매주 월 9시 팀 회의 → 반복 칩 + 시간 칩, 제목 '팀 회의'", () => {
    const r = parseQuickInput("매주 월 9시 팀 회의", now);
    expect(r.title).toBe("팀 회의");
    expect(labels(r)).toEqual(["recurrence:매주 월요일", "time:오전 9:00"]);
    expect(r.recurrence).toMatchObject({ type: "weekly", weekdays: [1] });
    expect(r.startAt?.getHours()).toBe(9);
  });

  it("N월 N일 + 저녁 7시 → startAt이 그날 19:00", () => {
    const target = makeNow({ month: 12, day: 24, hour: 0 });
    // now를 target 이전 날로 두어 올해/내년 판정을 고정한다
    const base = dayAfter(target, -3);
    base.setHours(12);
    const r = parseQuickInput("12월 24일 저녁 7시 가족 저녁", base);
    expect(r.title).toBe("가족 저녁");
    expect(kinds(r)).toEqual(["date", "time"]);
    expect(r.startAt).toEqual(new Date(target.getFullYear(), 11, 24, 19, 0));
    expect(r.dueAt).toBeNull();
  });

  it("내일 할 일 정리하기 → 날짜 칩 1개, disabled date면 원문 그대로", () => {
    const r = parseQuickInput("내일 할 일 정리하기", now);
    expect(r.title).toBe("할 일 정리하기");
    expect(kinds(r)).toEqual(["date"]);
    expect(r.startAt).toEqual(dayAfter(now, 1));
    const off = parseQuickInput("내일 할 일 정리하기", now, { disabled: new Set(["date"]) });
    expect(off.title).toBe("내일 할 일 정리하기");
    expect(off.tokens).toEqual([]);
  });

  it("격주 화요일 운동 → 반복 칩 없음, 날짜 칩 화요일, 제목 '격주 운동'", () => {
    const r = parseQuickInput("격주 화요일 운동", now);
    expect(kinds(r)).toEqual(["date"]);
    expect(r.tokens[0].label).toContain("(화)");
    expect(r.title).toBe("격주 운동");
    expect(r.recurrence).toBeNull();
    expect(r.startAt?.getDay()).toBe(2);
  });

  // Review Focus 1
  it.each(["5시간 작업", "시간표 정리", "월급 정산"])("FOCUS1 %s → 칩 0개, 제목 그대로", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
    expect(r.startAt).toBeNull();
  });

  // Review Focus 2
  it("FOCUS2 '내일'만 → 인식 안 함, 제목 '내일'", () => {
    const r = parseQuickInput("내일", now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("내일");
  });

  it.each(["", "   "])("FOCUS2 %j → 제목 빈 값, 칩 없음, throw 없음", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.title).toBe("");
    expect(r.tokens).toEqual([]);
    expect(r.startAt).toBeNull();
    expect(r.dueAt).toBeNull();
    expect(r.recurrence).toBeNull();
  });

  // Review Focus 3
  it("FOCUS3 수요일에 '이번 주 월요일 회의' → 칩 없음", () => {
    const r = parseQuickInput("이번 주 월요일 회의", now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("이번 주 월요일 회의");
  });

  it("FOCUS3 'N일 뒤' 연말 경계", () => {
    const dec30 = makeNow({ month: 12, day: 30 });
    const r = parseQuickInput("5일 뒤 회의", dec30);
    expect(r.startAt).toEqual(new Date(dec30.getFullYear(), 11, 30 + 5));
    expect(r.title).toBe("회의");
  });

  it("FOCUS3 'N일 뒤' 윤년 2월 29일 경유", () => {
    let base = makeNow({ month: 2, day: 28 });
    while (new Date(base.getFullYear(), 1, 29).getMonth() !== 1) {
      base = new Date(base.getFullYear() + 1, 1, 28, 12);
    }
    const r = parseQuickInput("1일 뒤 회의", base);
    expect(r.startAt).toEqual(new Date(base.getFullYear(), 1, 29));
  });

  it("FOCUS3 'N일 뒤'는 DST 전환일에도 달력 날짜 기준(24시간 가산 아님)", () => {
    // DST가 없는 TZ에서도 달력 산술 결과가 같아야 한다
    for (const n of [1, 3, 7, 30, 120]) {
      const r = parseQuickInput(`${n}일 뒤 회의`, now);
      expect(r.startAt).toEqual(dayAfter(now, n));
      expect(r.startAt?.getHours()).toBe(0);
    }
  });

  // Review Focus 4
  it("FOCUS4 '매주 일 회의'와 '매주 일요일 회의' 모두 일요일 weekly", () => {
    for (const s of ["매주 일 회의", "매주 일요일 회의"]) {
      const r = parseQuickInput(s, now);
      expect(r.recurrence).toMatchObject({ type: "weekly", weekdays: [0] });
      expect(r.title).toBe("회의");
      expect(kinds(r)).toEqual(["recurrence"]);
    }
  });

  it("FOCUS4 '3일 뒤'와 혼동 없음", () => {
    const r = parseQuickInput("3일 뒤 회의", now);
    expect(kinds(r)).toEqual(["date"]);
    expect(r.recurrence).toBeNull();
    expect(r.startAt).toEqual(dayAfter(now, 3));
  });

  // Review Focus 5
  it("FOCUS5 '내일 모레 회의' → 첫 일치만 칩, 둘째는 제목에 남음", () => {
    const r = parseQuickInput("내일 모레 회의", now);
    expect(kinds(r)).toEqual(["date"]);
    expect(r.startAt).toEqual(dayAfter(now, 1));
    expect(r.title).toBe("모레 회의");
  });

  it.each(["내ㅇ", "오후 3", "오", "오후", "매", "매주 ", "내일ㅎ", "12월", "3일 ㄷ"])(
    "FOCUS5 조합 중간 상태 %j → throw 없음",
    (s) => {
      expect(() => parseQuickInput(s, now)).not.toThrow();
    },
  );

  it.each(["내ㅇ", "오후 3"])("FOCUS5 %j → 부분 인식 없음", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
  });

  it("'저녁 12시'는 인식하지 않는다", () => {
    const r = parseQuickInput("저녁 12시 회의", now);
    expect(r.tokens).toEqual([]);
  });

  it("'12월 3일 뒤 회의' → 날짜 칩은 12월 3일(+3일 아님), '뒤'는 제목에 남음", () => {
    const r = parseQuickInput("12월 3일 뒤 회의", now);
    expect(kinds(r)).toEqual(["date"]);
    expect(r.tokens[0].label).toContain("12월 3일");
    expect(r.startAt?.getMonth()).toBe(11);
    expect(r.startAt?.getDate()).toBe(3);
    expect(r.startAt).not.toEqual(dayAfter(now, 3));
    expect(r.title).toBe("뒤 회의");
  });
});
