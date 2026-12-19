import { dateRules } from "./dateRules";
import { createParser } from "./engine";
import { timeRules } from "./timeRules";
import type { Rule } from "./types";

// 반복 규칙은 Task 4에서 채운다.
const defaultRules: Rule[] = [...dateRules, ...timeRules];

export const parseQuickInput = createParser(defaultRules);
export { createParser } from "./engine";
export type {
  QuickInputKind,
  QuickInputToken,
  QuickInputOptions,
  QuickInputResult,
} from "./types";
