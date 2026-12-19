import { dateRules } from "./dateRules";
import { createParser } from "./engine";
import { recurrenceRules } from "./recurrenceRules";
import { timeRules } from "./timeRules";
const defaultRules = [...recurrenceRules, ...dateRules, ...timeRules];
export const parseQuickInput = createParser(defaultRules);
export { createParser } from "./engine";
