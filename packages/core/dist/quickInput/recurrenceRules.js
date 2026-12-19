import { WEEKDAY_LABELS } from "../recurring/recurrenceForm";
import { absorbParticle, isWordEnd, isWordStart } from "./boundaries";
import { formatRecurrenceLabel } from "./labels";
const WD = WEEKDAY_LABELS.join(""); // 일~토 (0=일 … 6=토)
/** 일치 끝 뒤의 "에"를 처리하고 단어 끝인지 검사한다. 실패하면 null. */
const finish = (text, end) => {
    const e = absorbParticle(text, end);
    return isWordEnd(text, e) ? e : null;
};
const build = (text, start, end, value, label) => {
    if (!isWordStart(text, start))
        return null;
    const e = finish(text, end);
    if (e === null)
        return null;
    return { kind: "recurrence", start, end: e, value, label };
};
/** "매주" 뒤의 요일 목록("월", "월요일", "월수금", "월, 수")을 읽는다. 단어 끝으로 끝나는 가장 긴 형태. */
const readWeekdays = (text, from) => {
    let i = from;
    while (text[i] === " ")
        i++;
    const days = [];
    let best = null;
    for (;;) {
        const idx = WD.indexOf(text[i] ?? "");
        if (idx < 0 || !text[i])
            break;
        days.push(idx);
        i++;
        if (text.startsWith("요일", i))
            i += 2;
        if (finish(text, i) !== null)
            best = { days: [...new Set(days)].sort((a, b) => a - b), end: i };
        const sep = /^\s*[,·/]\s*/.exec(text.slice(i));
        if (sep)
            i += sep[0].length;
    }
    return best;
};
const dailyRule = {
    kind: "recurrence",
    find: (text) => {
        const out = [];
        for (const m of text.matchAll(/매일/g)) {
            const r = build(text, m.index, m.index + 2, { kind: "recurrence", type: "daily" }, formatRecurrenceLabel({ type: "daily" }));
            if (r)
                out.push(r);
        }
        return out;
    },
};
const weeklyRule = {
    kind: "recurrence",
    find: (text) => {
        const out = [];
        for (const m of text.matchAll(/매주/g)) {
            const start = m.index;
            const after = start + 2;
            const wd = readWeekdays(text, after);
            const r = wd
                ? build(text, start, wd.end, { kind: "recurrence", type: "weekly", weekdays: wd.days }, formatRecurrenceLabel({ type: "weekly", weekdays: wd.days }))
                : build(text, start, after, { kind: "recurrence", type: "weekly", needsAnchor: "weekday" }, formatRecurrenceLabel({ type: "weekly" }));
            if (r)
                out.push(r);
        }
        return out;
    },
};
const GROUP = {
    평일: { weekdays: [1, 2, 3, 4, 5], word: "평일" },
    주말: { weekdays: [0, 6], word: "주말" },
};
const groupRule = {
    kind: "recurrence",
    find: (text) => {
        const out = [];
        for (const m of text.matchAll(/평일|주말/g)) {
            const start = m.index;
            if (!isWordStart(text, start))
                continue;
            let end = start + 2;
            if (text.startsWith("마다", end))
                end += 2;
            // 단독 "평일"·"주말"은 공백·문장 끝 앞에서만 인정(조사·합성어 제외)
            if (!isWordEnd(text, end))
                continue;
            const g = GROUP[m[0]];
            out.push({
                kind: "recurrence",
                start,
                end,
                value: { kind: "recurrence", type: "weekly", weekdays: g.weekdays },
                label: formatRecurrenceLabel({ type: "weekly", ...g }),
            });
        }
        return out;
    },
};
const monthlyRule = {
    kind: "recurrence",
    find: (text) => {
        const out = [];
        for (const m of text.matchAll(/매달|매월/g)) {
            const start = m.index;
            const after = start + 2;
            const dm = /^\s*(\d{1,2})일/.exec(text.slice(after));
            let r;
            if (dm) {
                const day = Number(dm[1]);
                if (day < 1 || day > 31)
                    continue; // "32일"은 일 값으로도, 빈 "매달"로도 잡지 않는다
                r = build(text, start, after + dm[0].length, { kind: "recurrence", type: "monthly", monthDay: day }, formatRecurrenceLabel({ type: "monthly", monthDay: day }));
            }
            else {
                r = build(text, start, after, { kind: "recurrence", type: "monthly", needsAnchor: "monthDay" }, formatRecurrenceLabel({ type: "monthly" }));
            }
            if (r)
                out.push(r);
        }
        return out;
    },
};
export const recurrenceRules = [dailyRule, weeklyRule, groupRule, monthlyRule];
