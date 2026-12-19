import { dateRules } from "./dateRules";
import { createParser } from "./engine";
import type { Rule } from "./types";

// 시간·반복 규칙은 Task 3~4에서 채운다.
const defaultRules: Rule[] = [...dateRules];

export const parseQuickInput = createParser(defaultRules);
export { createParser } from "./engine";
export type {
  QuickInputKind,
  QuickInputToken,
  QuickInputOptions,
  QuickInputResult,
} from "./types";
