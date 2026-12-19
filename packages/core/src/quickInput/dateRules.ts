import { WEEKDAY_LABELS } from "../recurring/recurrenceForm";
import { absorbParticle, isWordEnd, isWordStart } from "./boundaries";
import { formatDateLabel } from "./labels";
import type { Rule, RuleMatch } from "./types";

const startOfDay = (now: Date): Date =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate());

const addDays = (base: Date, n: number): Date =>
  new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);

/** 일치 끝 뒤의 "까지"·"에"를 처리하고 단어 끝인지 검사한다. 실패하면 null. */
const finish = (text: string, end: number): { end: number; until: boolean } | null => {
  let until = false;
  let e = end;
  if (text.startsWith("까지", e)) {
    until = true;
    e += 2;
  }
  e = absorbParticle(text, e);
  return isWordEnd(text, e) ? { end: e, until } : null;
};

const build = (
  text: string,
  start: number,
  coreEnd: number,
  date: Date,
  word?: string,
): RuleMatch | null => {
  if (!isWordStart(text, start)) return null;
  const f = finish(text, coreEnd);
  if (!f) return null;
  return {
    kind: "date",
    start,
    end: f.end,
    value: { kind: "date", date, until: f.until },
    label: formatDateLabel(date, word, f.until),
  };
};

const collect = (
  text: string,
  re: RegExp,
  make: (m: RegExpExecArray) => { date: Date; word?: string } | null,
): RuleMatch[] => {
  const out: RuleMatch[] = [];
  for (const m of text.matchAll(re)) {
    const made = make(m as RegExpExecArray);
    if (!made) continue;
    const r = build(text, m.index!, m.index! + m[0].length, made.date, made.word);
    if (r) out.push(r);
  }
  return out;
};

const RELATIVE: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 };
const WD = WEEKDAY_LABELS.join(""); // 일~토

const relativeRule: Rule = {
  kind: "date",
  find: (text, now) =>
    collect(text, /오늘|내일|모레|글피/g, (m) => ({
      date: addDays(startOfDay(now), RELATIVE[m[0]]),
      word: m[0],
    })),
};

const afterDaysRule: Rule = {
  kind: "date",
  find: (text, now) =>
    collect(text, /(\d+)\s*일\s*(?:뒤|후)/g, (m) => {
      // "12월 3일 뒤"의 "3일 뒤"는 N일 뒤가 아니다(N월 N일 규칙도 이 형태는 잡지 않아 통째로 인식 안 함)
      if (/\d+월\s*$/.test(text.slice(0, m.index))) return null;
      const n = Number(m[1]);
      if (n < 1 || n > 365) return null;
      return { date: addDays(startOfDay(now), n) };
    }),
};

const weekdayRule: Rule = {
  kind: "date",
  find: (text, now) =>
    collect(text, new RegExp(`([${WD}])요일`, "g"), (m) => {
      // "이번/다음 주 월요일"의 요일만 따로 잡지 않는다(지난 요일이면 통째로 일치 없음).
      // "지난주/저번 주 금요일"은 과거라 아무 날짜로도 잡지 않는다.
      if (/(?:이번|다음|지난|저번)\s*주\s*$/.test(text.slice(0, m.index))) return null;
      const today = startOfDay(now);
      const diff = (WD.indexOf(m[1]) - today.getDay() + 7) % 7;
      return { date: addDays(today, diff) };
    }),
};

const weekRule: Rule = {
  kind: "date",
  find: (text, now) =>
    collect(text, new RegExp(`(이번|다음)\\s*주\\s*([${WD}])요일`, "g"), (m) => {
      const today = startOfDay(now);
      const mondayOffset = (today.getDay() + 6) % 7; // 월요일 시작
      const weekStart = addDays(today, -mondayOffset + (m[1] === "다음" ? 7 : 0));
      const idx = (WD.indexOf(m[2]) + 6) % 7; // 월=0 ~ 일=6
      const date = addDays(weekStart, idx);
      if (date < today) return null;
      return { date };
    }),
};

/** pos 뒤에 단독 "뒤"·"후"(또는 "뒤에"·"후에")가 오는가. "뒤풀이"·"후배"처럼 뒤·후로 시작하는 단어는 아니다. */
const followedByAfterWord = (text: string, pos: number): boolean => {
  const m = /^\s*(?:뒤|후)/.exec(text.slice(pos));
  return m !== null && isWordEnd(text, absorbParticle(text, pos + m[0].length));
};

const monthDayRule: Rule = {
  kind: "date",
  find: (text, now) =>
    collect(text, /(\d{1,2})월\s*(\d{1,2})일/g, (m) => {
      // 연도가 앞에 붙거나("2028년 1월 5일") 뒤에 뒤·후가 붙으면("12월 3일 뒤") 다른 날을 뜻하므로 잡지 않는다
      if (/\d+년\s*$/.test(text.slice(0, m.index))) return null;
      if (followedByAfterWord(text, m.index! + m[0].length)) return null;
      const month = Number(m[1]);
      const day = Number(m[2]);
      const today = startOfDay(now);
      const make = (y: number): Date | null => {
        const d = new Date(y, month - 1, day);
        return d.getMonth() === month - 1 && d.getDate() === day ? d : null;
      };
      const thisYear = make(today.getFullYear());
      if (!thisYear) return null;
      if (thisYear >= today) return { date: thisYear };
      const next = make(today.getFullYear() + 1);
      return next ? { date: next } : null;
    }),
};

export const dateRules: Rule[] = [
  relativeRule,
  afterDaysRule,
  weekdayRule,
  weekRule,
  monthDayRule,
];
