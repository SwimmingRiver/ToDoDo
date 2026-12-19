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
/** 일치 끝 뒤에 "마다"가 붙어 있고 그 뒤가 깨끗하게 끝나면 "마다"까지 포함한 끝을 돌려준다. */
const withMada = (text, end) => text.startsWith("마다", end) && finish(text, end + 2) !== null ? end + 2 : end;
/**
 * "매주" 뒤의 요일 목록("월", "월요일", "월수금", "월, 수", "월요일마다")을 읽는다. 단어 끝으로 끝나는 가장 긴 형태.
 * 깨끗한 끝이 없을 때(best = null) weeklyRule이 판단할 단서:
 * - count: 읽은 요일 글자 수, fullForm: "요일"까지 쓴 요일이 있었는가
 * - stop: 요일 읽기가 멈춘 위치(요일 아닌 글자가 붙은 곳)
 */
const readWeekdays = (text, from) => {
    let i = from;
    while (text[i] === " ")
        i++;
    const days = [];
    let best = null;
    let fullForm = false;
    for (;;) {
        const idx = WD.indexOf(text[i] ?? "");
        if (idx < 0 || !text[i])
            break;
        days.push(idx);
        i++;
        if (text.startsWith("요일", i)) {
            i += 2;
            fullForm = true;
        }
        const e = withMada(text, i);
        if (finish(text, e) !== null)
            best = { days: [...new Set(days)].sort((a, b) => a - b), end: e };
        if (e !== i)
            break; // "마다" 뒤로는 요일 목록이 이어지지 않는다
        const sep = /^\s*[,·/]\s*/.exec(text.slice(i));
        if (sep)
            i += sep[0].length;
    }
    return { best, count: days.length, fullForm, stop: i };
};
/** 요일 목록 뒤에 붙으면 요일을 뜻한다고 보는 조사. */
const PARTICLE = /^(?:은|는|이|가|을|를|에|엔|도|만|의|와|과|로|부터|까지)/;
const dailyRule = {
    kind: "recurrence",
    find: (text) => {
        const out = [];
        for (const m of text.matchAll(/매일/g)) {
            const r = build(text, m.index, withMada(text, m.index + 2), { kind: "recurrence", type: "daily" }, formatRecurrenceLabel({ type: "daily" }));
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
            const { best: wd, count, fullForm, stop } = readWeekdays(text, after);
            // 요일을 읽었는데 깨끗하게 끝나지 않을 때:
            // - "월요일엔"처럼 "요일"까지 쓴 요일, "월수금은"처럼 요일 목록 뒤에 조사가 붙으면 요일을 뜻하므로
            //   빈 "매주"로 강등하지 않고 일치 없음(조용히 다른 요일이 되는 것을 막는다)
            // - "수영", "일기", "금월급"처럼 요일 글자로 시작하는 일반 단어는 빈 "매주"(단어는 제목에 남김)
            if (!wd && count > 0 && (fullForm || (count >= 2 && PARTICLE.test(text.slice(stop)))))
                continue;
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
            // "이번 주말", "다음 주 평일", "이번주 주말"은 특정 주를 가리키므로 반복이 아니다
            if (/(?:이번|다음|지난|저번)\s*(?:주\s*)?$/.test(text.slice(0, start)))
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
            const rest = text.slice(after);
            // "N일"·"말일"이 이어지면 일 값으로만 본다: 1~31일이 아니면 빈 "매달"로 강등하지 않고 일치 없음
            if (/^\s*말일/.test(rest))
                continue;
            const dm = /^\s*(\d+)일/.exec(rest);
            let r;
            if (dm) {
                const day = Number(dm[1]);
                if (dm[1].length > 2 || day < 1 || day > 31)
                    continue; // "32일"·"100일"
                r = build(text, start, withMada(text, after + dm[0].length), { kind: "recurrence", type: "monthly", monthDay: day }, formatRecurrenceLabel({ type: "monthly", monthDay: day }));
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
