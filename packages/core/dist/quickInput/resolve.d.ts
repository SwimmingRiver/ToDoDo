import { type RecurrenceFormValue } from "../recurring/recurrenceForm";
import type { RuleMatch } from "./types";
export interface ResolvedTokens {
    startAt: Date | null;
    dueAt: Date | null;
    recurrence: RecurrenceFormValue | null;
}
/**
 * 반복의 종료일로 쓸 수 없는(시작일보다 앞선) 날짜 일치. 엔진은 이 일치를 빼고 다시 해석한다.
 */
export declare const findInvalidUntilDate: (matches: RuleMatch[], base: Date) => RuleMatch | null;
/**
 * 토큰 값 → startAt/dueAt/recurrence. base는 기준 날짜(로컬)이며 시각은 무시한다.
 * 반환 Date는 모두 로컬 기준.
 */
export declare const resolveTokens: (matches: RuleMatch[], base: Date) => ResolvedTokens;
