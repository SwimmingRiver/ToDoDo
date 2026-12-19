import { dateRules } from "./dateRules";
import { createParser } from "./engine";
import { recurrenceRules } from "./recurrenceRules";
import { timeRules } from "./timeRules";
import type { Rule } from "./types";

const defaultRules: Rule[] = [...recurrenceRules, ...dateRules, ...timeRules];

export const parseQuickInput = createParser(defaultRules);
export { createParser } from "./engine";
export type {
  QuickInputKind,
  QuickInputToken,
  QuickInputOptions,
  QuickInputResult,
} from "./types";
