import type { RecurrenceFormValue } from "../recurring/recurrenceForm";
export type QuickInputKind = "recurrence" | "date" | "time";
export interface QuickInputToken {
    kind: QuickInputKind;
    start: number;
    end: number;
    label: string;
}
export interface QuickInputOptions {
    disabled?: ReadonlySet<QuickInputKind>;
    baseDate?: Date;
}
export interface QuickInputResult {
    title: string;
    tokens: QuickInputToken[];
    startAt: Date | null;
    dueAt: Date | null;
    recurrence: RecurrenceFormValue | null;
}
export type RuleValue = {
    kind: "date";
    date: Date;
    until: boolean;
} | {
    kind: "time";
    hour: number;
    minute: number;
    until: boolean;
} | {
    kind: "recurrence";
    type: "daily" | "weekly" | "monthly";
    weekdays?: number[];
    monthDay?: number;
    needsAnchor?: "weekday" | "monthDay";
};
export interface RuleMatch {
    kind: QuickInputKind;
    start: number;
    end: number;
    value: RuleValue;
    label: string;
}
export interface Rule {
    kind: QuickInputKind;
    find(text: string, now: Date): RuleMatch[];
}
