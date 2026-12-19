import { createParser } from "./engine";
import type { Rule } from "./types";

// 규칙은 Task 2~4에서 채운다.
const defaultRules: Rule[] = [];

export const parseQuickInput = createParser(defaultRules);
export { createParser } from "./engine";
export type {
  QuickInputKind,
  QuickInputToken,
  QuickInputOptions,
  QuickInputResult,
} from "./types";
