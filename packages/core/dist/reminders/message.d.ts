/**
 * 알림 본문의 "도도 문구". 마감형(일반 할 일)과 루틴형(살아 있는 반복 회차)으로 나뉜다.
 * - 마감형: 상황 문구(상태 인정) 뒤에 시점 문구(남은 시간 + 도도 말투)를 붙인다. 정각에는 상황 문구를 붙이지 않는다.
 * - 루틴형: 약 챙겨 먹기처럼 마감이 아니라 "시간"이라, 마감·떨림·진행도 말 없이 시점 문구만 쓴다.
 * 문구는 2026-12-19 사용자 확정(docs/superpowers/specs/2026-12-19-reminder-copy-cleanup-design.md,
 * 도도 성격 설정안 v2). 한 알림에 느낌표는 최대 1개다.
 * reminder-proxy가 발송 직전에 쓰고, 웹·앱이 같은 규칙을 볼 수 있게 core에 둔다.
 * firebase를 import하지 않는다.
 */
import { type ReminderOffsetMinutes, type ReminderPresetOffset } from "./index";
/** deadline = 마감이 있는 일반 할 일, routine = 살아 있는 반복 회차(recurrence != null). */
export type ReminderKind = "deadline" | "routine";
export type ReminderSituation = "almostDone" | "inProgressLong" | "inProgress" | "notStarted" | "none";
export interface ChildProgress {
    total: number;
    done: number;
}
export interface SituationInput {
    status: string;
    dueAt: string;
    /** 알림이 울리는 시각(ms). "N일 동안"은 시작부터 이 시각까지 지난 기간이다. */
    fireAt: number;
    startAt: string | null;
    createdAt: string | null;
    /** null = 조회 실패 등으로 모름. */
    children: ChildProgress | null;
}
export declare const ALMOST_DONE_MIN_CHILDREN = 2;
export declare const ALMOST_DONE_RATIO = 0.7;
export declare const LONG_TASK_DAYS = 7;
/** 상황 문구: 상태만 인정하고 제안은 넣지 않는다(제안은 시점 문구에만 — 한 알림에 제안이 두 번 들어가지 않게). */
export declare const REMINDER_SITUATION_LINES: Record<Exclude<ReminderSituation, "none">, readonly string[]>;
/** 마감형 시점 문구: 모든 후보에 남은 시간이 숫자로 들어간다. 알림 기록(벨 메뉴)은 reminderHistoryLabel을 쓴다. */
export declare const REMINDER_TIMING_LINES: Record<ReminderPresetOffset, readonly string[]>;
/** 루틴형 시점 문구. 기준은 마감이 아니라 반복 회차의 시작 시각이다. */
export declare const REMINDER_ROUTINE_TIMING_LINES: Record<ReminderPresetOffset, readonly string[]>;
/** 직접 입력(프리셋 외) 시점 문구. {n}은 "2시간"·"3일"·"90분"처럼 단위가 붙은 값이다. */
export declare const REMINDER_CUSTOM_TIMING_LINES: Record<ReminderKind, readonly string[]>;
export declare const classifyReminderSituation: (input: SituationInput) => {
    situation: ReminderSituation;
    days: number | null;
};
/** 후보 중 하나를 seed로 고른다. 후보가 없으면 null — 문구 한 줄 때문에 알림이 실패하면 안 된다. */
export declare const pickReminderLine: (lines: readonly string[], seed: string) => string | null;
export declare const buildReminderMessage: (args: {
    situation: ReminderSituation;
    days: number | null;
    offset: ReminderOffsetMinutes;
    seed: string;
    /** 기본 deadline. routine이면 상황 문구 없이 루틴 시점 문구만 쓴다. */
    kind?: ReminderKind;
}) => string;
