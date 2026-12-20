import { absorbParticle, isWordEnd, isWordStart } from "./boundaries";
import { formatTimeLabel } from "./labels";
import type { Rule, RuleMatch } from "./types";

const AM_PREFIXES = ["새벽", "아침", "오전"];

/**
 * 시 값을 24시간제로 바꾼다. 인식하지 않는 값(0시, 오전 12시, 범위 밖)은 null.
 * 접두어 없음: 1~6시는 오후, 7~11시는 오전, 12시는 정오, 13~23은 24시간제 그대로.
 */
export const to24Hour = (prefix: string | undefined, hour: number): number | null => {
  if (!Number.isInteger(hour) || hour < 1 || hour > 23) return null;
  if (prefix === undefined) return hour <= 6 ? hour + 12 : hour;
  if (hour > 12) return null;
  if (AM_PREFIXES.includes(prefix)) return hour === 12 ? null : hour;
  if (prefix === "오후") return hour === 12 ? 12 : hour + 12;
  if (prefix === "저녁") return hour === 12 ? null : hour + 12; // 저녁 12시는 자정
  // 낮: 1~6시만 오후, 7~12시는 쓴 그대로(낮 11시 = 11:00)
  if (prefix === "낮") return hour <= 6 ? hour + 12 : hour;
  // 밤: 6~11시만 +12, 1~5시는 새벽 시각 그대로, 12시(자정)는 인식하지 않음
  if (prefix === "밤") return hour === 12 ? null : hour >= 6 ? hour + 12 : hour;
  return null;
};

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
  hour: number,
  minute: number,
): RuleMatch | null => {
  if (!isWordStart(text, start)) return null;
  const f = finish(text, coreEnd);
  if (!f) return null;
  return {
    kind: "time",
    start,
    end: f.end,
    value: { kind: "time", hour, minute, until: f.until },
    label: formatTimeLabel(hour, minute, f.until),
  };
};

const collect = (
  text: string,
  re: RegExp,
  make: (m: RegExpExecArray) => { hour: number; minute: number; coreEnd?: number }[],
): RuleMatch[] => {
  const out: RuleMatch[] = [];
  for (const m of text.matchAll(re)) {
    const start = m.index!;
    // 후보를 긴 것부터 시도한다(예: "3시 반드시"는 "3시 반"이 단어 끝에서 실패 → "3시").
    for (const c of make(m as RegExpExecArray)) {
      const r = build(text, start, start + (c.coreEnd ?? m[0].length), c.hour, c.minute);
      if (r) {
        out.push(r);
        break;
      }
    }
  }
  return out;
};

const PREFIX = `${[...AM_PREFIXES, "낮", "오후", "저녁", "밤"].join("|")}`;

const hourRule: Rule = {
  kind: "time",
  find: (text) =>
    collect(
      text,
      new RegExp(`(?:(${PREFIX})\\s*)?(\\d{1,2})시(?:\\s*(?:(\\d{1,2})분|(반)))?`, "g"),
      (m) => {
        const hour = to24Hour(m[1], Number(m[2]));
        if (hour === null) return [];
        const hourEnd = m[0].indexOf("시") + 1; // 접두어에는 "시"가 없다
        const base = { hour, minute: 0, coreEnd: hourEnd };
        if (m[4]) return [{ hour, minute: 30 }, base];
        if (m[3] !== undefined) {
          const minute = Number(m[3]);
          // 분이 범위 밖이면 "N시"만 남기지 않고 통째로 일치 없음
          return minute <= 59 ? [{ hour, minute }, base] : [];
        }
        return [base];
      },
    ),
};

const clockRule: Rule = {
  kind: "time",
  find: (text) =>
    collect(text, /(\d{1,2}):(\d{2})(?!:?\d)/g, (m) => {
      const written = Number(m[1]);
      const minute = Number(m[2]);
      if (written > 23 || minute > 59 || (written === 0 && minute === 0)) return [];
      // 0 없이 쓴 시(3:30)는 접두어 없는 N시처럼 1~6시를 오후로 본다. 03:30처럼 앞자리 0이면 24시간제 그대로.
      const hour = m[1].length === 1 && written >= 1 ? (to24Hour(undefined, written) ?? written) : written;
      return [{ hour, minute }];
    }),
};

const noonRule: Rule = {
  kind: "time",
  find: (text) => collect(text, /정오/g, () => [{ hour: 12, minute: 0 }]),
};

export const timeRules: Rule[] = [hourRule, clockRule, noonRule];
