import { END_DATE_BEFORE_START_ERROR, getRecurrenceValidationError, } from "../recurring/recurrenceForm";
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const withTime = (day, time) => time
    ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hour, time.minute)
    : startOfDay(day);
/** 로컬 "YYYY-MM-DD" 키(recurrenceForm.ts의 endDate 형식과 같음). */
const toLocalDateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const pick = (matches) => {
    let date;
    let time;
    let recurrence;
    for (const { value } of matches) {
        if (value.kind === "date")
            date ?? (date = value);
        else if (value.kind === "time")
            time ?? (time = value);
        else
            recurrence ?? (recurrence = value);
    }
    return { date, time, recurrence };
};
/** from 이후(같은 날 포함) 처음으로 일(日)이 day인 날. 없는 날짜(31일 등)인 달은 건너뛴다. */
const nextMonthDay = (from, day) => {
    for (let i = 0; i < 12; i++) {
        const d = new Date(from.getFullYear(), from.getMonth() + i, day);
        if (d.getDate() === day && d >= from)
            return d;
    }
    return from;
};
const planRecurrence = (rec, date, time, base) => {
    // 까지 없는 날짜는 시작일, 까지 붙은 날짜는 종료일(시작일은 base). 시간의 까지는 시각으로만 쓴다.
    let startDay = date && !date.until ? startOfDay(date.date) : startOfDay(base);
    if (rec.type === "monthly" && rec.monthDay)
        startDay = nextMonthDay(startDay, rec.monthDay);
    const startAt = withTime(startDay, time);
    const indefinite = {
        type: rec.type,
        ...(rec.type === "weekly"
            ? { weekdays: rec.weekdays?.length ? [...rec.weekdays] : [startAt.getDay()] }
            : {}),
        endType: "indefinite",
        endDate: null,
    };
    if (!date?.until)
        return { startAt, recurrence: indefinite, invalidEnd: false };
    const bounded = {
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
export const findInvalidUntilDate = (matches, base) => {
    const { date, time, recurrence } = pick(matches);
    if (!recurrence || !date?.until)
        return null;
    if (!planRecurrence(recurrence, date, time, base).invalidEnd)
        return null;
    return matches.find((m) => m.value === date) ?? null;
};
/**
 * 토큰 값 → startAt/dueAt/recurrence. base는 기준 날짜(로컬)이며 시각은 무시한다.
 * 반환 Date는 모두 로컬 기준.
 */
export const resolveTokens = (matches, base) => {
    const { date, time, recurrence } = pick(matches);
    if (recurrence) {
        const plan = planRecurrence(recurrence, date, time, base);
        return { startAt: plan.startAt, dueAt: null, recurrence: plan.recurrence };
    }
    if (!date && !time)
        return { startAt: null, dueAt: null, recurrence: null };
    // 날짜·시간이 떨어져 있어도 한 할 일은 하나의 시작/마감만 가지므로 합친다.
    const at = withTime(date ? date.date : base, time);
    const until = Boolean(date?.until || time?.until);
    return until
        ? { startAt: null, dueAt: at, recurrence: null }
        : { startAt: at, dueAt: null, recurrence: null };
};
