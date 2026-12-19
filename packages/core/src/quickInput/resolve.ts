import {
  END_DATE_BEFORE_START_ERROR,
  getRecurrenceValidationError,
  type RecurrenceFormValue,
} from "../recurring/recurrenceForm";
import type { RuleMatch, RuleValue } from "./types";

export interface ResolvedTokens {
  startAt: Date | null;
  dueAt: Date | null;
  recurrence: RecurrenceFormValue | null;
}

type DateValue = Extract<RuleValue, { kind: "date" }>;
type TimeValue = Extract<RuleValue, { kind: "time" }>;
type RecurrenceValue = Extract<RuleValue, { kind: "recurrence" }>;

const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const withTime = (day: Date, time: TimeValue | undefined): Date =>
  time
    ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hour, time.minute)
    : startOfDay(day);

/** 로컬 "YYYY-MM-DD" 키(recurrenceForm.ts의 endDate 형식과 같음). */
const toLocalDateKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const pick = (matches: RuleMatch[]) => {
  let date: DateValue | undefined;
  let time: TimeValue | undefined;
  let recurrence: RecurrenceValue | undefined;
  for (const { value } of matches) {
    if (value.kind === "date") date ??= value;
    else if (value.kind === "time") time ??= value;
    else recurrence ??= value;
  }
  return { date, time, recurrence };
};

/** from 이후(같은 날 포함) 처음으로 일(日)이 day인 날. 없는 날짜(31일 등)인 달은 건너뛴다. */
const nextMonthDay = (from: Date, day: number): Date => {
  for (let i = 0; i < 12; i++) {
    const d = new Date(from.getFullYear(), from.getMonth() + i, day);
    if (d.getDate() === day && d >= from) return d;
  }
  return from;
};

interface RecurrencePlan {
  startAt: Date;
  recurrence: RecurrenceFormValue;
  /** 종료일(까지 붙은 날짜)이 시작일보다 앞서 쓸 수 없음 */
  invalidEnd: boolean;
}

const planRecurrence = (
  rec: RecurrenceValue,
  date: DateValue | undefined,
  time: TimeValue | undefined,
  base: Date,
): RecurrencePlan => {
  // 까지 없는 날짜는 시작일, 까지 붙은 날짜는 종료일(시작일은 base). 시간의 까지는 시각으로만 쓴다.
  let startDay = date && !date.until ? startOfDay(date.date) : startOfDay(base);
  if (rec.type === "monthly" && rec.monthDay) startDay = nextMonthDay(startDay, rec.monthDay);
  const startAt = withTime(startDay, time);

  const indefinite: RecurrenceFormValue = {
    type: rec.type,
    ...(rec.type === "weekly"
      ? { weekdays: rec.weekdays?.length ? [...rec.weekdays] : [startAt.getDay()] }
      : {}),
    endType: "indefinite",
    endDate: null,
  };
  if (!date?.until) return { startAt, recurrence: indefinite, invalidEnd: false };

  const bounded: RecurrenceFormValue = {
    ...indefinite,
    endType: "untilDate",
    endDate: toLocalDateKey(date.date),
  };
  const error = getRecurrenceValidationError(bounded, `${toLocalDateKey(startDay)}T00:00`);
  return error === END_DATE_BEFORE_START_ERROR
    ? { startAt, recurrence: indefinite, invalidEnd: true }
    : { startAt, recurrence: bounded, invalidEnd: false };
};

/**
 * 반복의 종료일로 쓸 수 없는(시작일보다 앞선) 날짜 일치. 엔진은 이 일치를 빼고 다시 해석한다.
 */
export const findInvalidUntilDate = (matches: RuleMatch[], base: Date): RuleMatch | null => {
  const { date, time, recurrence } = pick(matches);
  if (!recurrence || !date?.until) return null;
  if (!planRecurrence(recurrence, date, time, base).invalidEnd) return null;
  return matches.find((m) => m.value === date) ?? null;
};

/**
 * 토큰 값 → startAt/dueAt/recurrence. base는 기준 날짜(로컬)이며 시각은 무시한다.
 * 반환 Date는 모두 로컬 기준.
 */
export const resolveTokens = (matches: RuleMatch[], base: Date): ResolvedTokens => {
  const { date, time, recurrence } = pick(matches);

  if (recurrence) {
    const plan = planRecurrence(recurrence, date, time, base);
    return { startAt: plan.startAt, dueAt: null, recurrence: plan.recurrence };
  }

  if (!date && !time) return { startAt: null, dueAt: null, recurrence: null };

  // 날짜·시간이 떨어져 있어도 한 할 일은 하나의 시작/마감만 가지므로 합친다.
  const at = withTime(date ? date.date : base, time);
  const until = Boolean(date?.until || time?.until);
  return until
    ? { startAt: null, dueAt: at, recurrence: null }
    : { startAt: at, dueAt: null, recurrence: null };
};
