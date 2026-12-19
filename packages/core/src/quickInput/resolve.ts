import type { RecurrenceFormValue } from "../recurring/recurrenceForm";
import type { QuickInputOptions, RuleMatch } from "./types";

export interface ResolvedTokens {
  startAt: Date | null;
  dueAt: Date | null;
  recurrence: RecurrenceFormValue | null;
}

/** 자리표시: Task 5에서 채운다. */
export const resolveTokens = (
  _matches: RuleMatch[],
  _now: Date,
  _options?: QuickInputOptions,
): ResolvedTokens => ({ startAt: null, dueAt: null, recurrence: null });
