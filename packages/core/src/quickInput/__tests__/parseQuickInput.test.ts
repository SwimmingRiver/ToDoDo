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
    // TZ=America/New_York에서 돌릴 때 의미 있는 테스트(DST 전환일을 지나는 N에서 24시간 가산이면 01:00/23:00이 된다).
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

  it.each(["내ㅇ", "오후 3", "내일ㅎ", "3일 ㄷ"])("FOCUS5 %j → 부분 인식 없음", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
  });

  it("'저녁 12시'는 인식하지 않는다", () => {
    const r = parseQuickInput("저녁 12시 회의", now);
    expect(r.tokens).toEqual([]);
  });

  it.each(["12월 3일 뒤 회의", "12월 3일 후 회의"])("%s → 날짜 칩 없음(12월 3일도 +3일도 아님), 원문 그대로", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
    expect(r.startAt).toBeNull();
  });
});

describe("H:MM 시각", () => {
  const now = makeNow({ weekday: WED });
  it.each([
    ["3:30 회의", 15, 30],
    ["03:30 회의", 3, 30],
    ["9:05 회의", 9, 5],
  ] as const)("%s → 오늘 %i:%i, 제목 '회의'", (s, h, m) => {
    const r = parseQuickInput(s, now);
    expect(kinds(r)).toEqual(["time"]);
    expect(r.startAt).toEqual(new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m));
    expect(r.title).toBe("회의");
  });
});

describe("최종 리뷰 수정", () => {
  const now = makeNow({ weekday: WED });

  // I1
  it.each([
    ["매주 월요일마다 회의", [1], "매주 월요일", "회의"],
    ["매주 토요일마다 청소", [6], "매주 토요일", "청소"],
  ])("I1 %s → 요일 뒤 '마다' 흡수", (s, days, label, title) => {
    const r = parseQuickInput(s, now);
    expect(labels(r)).toEqual([`recurrence:${label}`]);
    expect(r.recurrence).toMatchObject({ type: "weekly", weekdays: days });
    expect(r.title).toBe(title);
  });

  it.each(["매주 월요일엔 회의", "매달 말일 정산", "매달 100일 기념"])(
    "I1 %s → 빈 매주/매달로 강등하지 않고 칩 없음",
    (s) => {
      const r = parseQuickInput(s, now);
      expect(r.tokens).toEqual([]);
      expect(r.recurrence).toBeNull();
      expect(r.title).toBe(s);
    },
  );

  it.each([
    ["매주 수영", "수영"],
    ["매주 일기 쓰기", "일기 쓰기"],
    ["매주 토론", "토론"],
    ["매주 금월급 정산", "금월급 정산"],
  ])("I1 %s → 일반 단어라 빈 매주 칩(시작일 요일), 단어는 제목에", (s, title) => {
    const r = parseQuickInput(s, now);
    expect(labels(r)).toEqual(["recurrence:매주"]);
    expect(r.recurrence).toMatchObject({ type: "weekly", weekdays: [now.getDay()] });
    expect(r.title).toBe(title);
  });

  it.each(["매주 월수금은 회의", "매주 토요일엔 청소"])("I1 %s → 요일 목록·'요일' 뒤 한글은 칩 없음", (s) => {
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
  });

  it("I1 매일마다 → daily, 매달 15일마다 → monthly 15", () => {
    const d = parseQuickInput("매일마다 운동", now);
    expect(labels(d)).toEqual(["recurrence:매일"]);
    expect(d.title).toBe("운동");
    const m = parseQuickInput("매달 15일마다 정산", now);
    expect(labels(m)).toEqual(["recurrence:매달 15일"]);
    expect(m.recurrence).toMatchObject({ type: "monthly" });
    expect(m.title).toBe("정산");
  });

  // I2
  it.each(["이번 주말 대청소", "다음 주말 여행", "이번주 주말 장보기", "이번 주 주말 장보기", "지난 주말 정리", "저번 주말 사진", "다음 주 평일 출장"])(
    "I2 %s → 주말·평일 반복으로 보지 않음",
    (s) => {
      const r = parseQuickInput(s, now);
      expect(r.recurrence).toBeNull();
      expect(kinds(r)).not.toContain("recurrence");
      expect(r.title).toBe(s);
    },
  );

  it("I2 단독 '주말 대청소'·'주말마다'는 그대로 인식", () => {
    expect(parseQuickInput("주말 대청소", now).recurrence).toMatchObject({ weekdays: [0, 6] });
    expect(parseQuickInput("주말마다 대청소", now).recurrence).toMatchObject({ weekdays: [0, 6] });
  });

  // I3
  it("I3 연도가 앞에 붙은 N월 N일은 인식하지 않음", () => {
    const s = `${now.getFullYear() + 2}년 1월 5일 회의`;
    const r = parseQuickInput(s, now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe(s);
  });

  it.each([
    ["12월 20일 뒤풀이", 12, 20, "뒤풀이"],
    ["5월 3일 후배 결혼식", 5, 3, "후배 결혼식"],
    ["12월 24일 후기 작성", 12, 24, "후기 작성"],
    ["1월 2일 후반 작업", 1, 2, "후반 작업"],
    ["5월 3일 후속 회의", 5, 3, "후속 회의"],
  ] as const)("I3 %s → 뒤·후로 시작하는 단어는 막지 않음(날짜 칩 유지)", (s, month, day, title) => {
    const jan1 = makeNow({ month: 1, day: 1 });
    const r = parseQuickInput(s, jan1);
    expect(kinds(r)).toEqual(["date"]);
    expect(r.startAt).toEqual(new Date(jan1.getFullYear(), month - 1, day));
    expect(r.title).toBe(title);
  });

  it.each(["12월 3일 뒤 회의", "12월 3일 후 회의", "12월 3일뒤 회의", "12월 3일 뒤에 회의"])(
    "I3 %s → 단독 뒤·후는 날짜 칩 없음",
    (s) => {
      const r = parseQuickInput(s, now);
      expect(r.tokens).toEqual([]);
      expect(r.title).toBe(s);
    },
  );

  it("I3 '3일 뒤풀이'는 N일 뒤 규칙도 잡지 않음(원래 단어 끝 검사)", () => {
    const r = parseQuickInput("3일 뒤풀이", now);
    expect(r.tokens).toEqual([]);
  });

  it.each(["지난주 금요일 회의록", "지난 주 금요일 회의록", "저번 주 금요일 회의록", "저번주 금요일 회의록"])(
    "I3 %s → 날짜 칩 없음",
    (s) => {
      const r = parseQuickInput(s, now);
      expect(r.tokens).toEqual([]);
      expect(r.title).toBe(s);
    },
  );

  // I4
  it("I4 반복 안의 까지: 시간 칩은 마감 접두 없이, 날짜 칩은 '종료 · '", () => {
    const r = parseQuickInput("매일 오후 3시까지 보고 12월 31일까지", now);
    expect(kinds(r)).toEqual(["recurrence", "time", "date"]);
    expect(r.tokens[1].label).toBe("오후 3:00");
    expect(r.tokens[2].label).toMatch(/^종료 · 12월 31일 \(.\)$/);
    expect(r.recurrence).toMatchObject({ type: "daily", endType: "untilDate" });
  });

  it("I4 반복 없으면 마감 라벨 그대로", () => {
    const r = parseQuickInput("오후 3시까지 보고 12월 31일까지", now);
    expect(r.tokens.map((t) => t.label)).toEqual(
      expect.arrayContaining(["마감 · 오후 3:00", expect.stringMatching(/^마감 · 12월 31일 \(.\)$/)]),
    );
  });
});
