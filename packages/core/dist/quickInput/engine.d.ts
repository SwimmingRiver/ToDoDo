import type { QuickInputOptions, QuickInputResult, Rule } from "./types";
export declare const createParser: (rules: Rule[]) => (text: string, now: Date, options?: QuickInputOptions) => QuickInputResult;
