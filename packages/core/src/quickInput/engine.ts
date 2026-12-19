import { resolveTokens } from "./resolve";
import type {
  QuickInputOptions,
  QuickInputResult,
  QuickInputToken,
  Rule,
  RuleMatch,
} from "./types";

const cleanTitle = (s: string): string => s.replace(/\s+/g, " ").trim();

export const createParser =
  (rules: Rule[]) =>
  (text: string, now: Date, options?: QuickInputOptions): QuickInputResult => {
    const fallback: QuickInputResult = {
      title: text.trim(),
      tokens: [],
      startAt: null,
      dueAt: null,
      recurrence: null,
    };

    // disabled 종류는 겹침 경쟁 전에 걸러낸다(다른 종류 일치를 밀어내지 않도록)
    const all = rules
      .flatMap((rule) => rule.find(text, now))
      .filter((m) => !options?.disabled?.has(m.kind));

    // 겹침 제거: 긴 일치 우선, 같으면 앞선 일치 우선
    const byLength = [...all].sort(
      (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start,
    );
    const kept: RuleMatch[] = [];
    for (const m of byLength) {
      if (!kept.some((k) => m.start < k.end && k.start < m.end)) kept.push(m);
    }
    kept.sort((a, b) => a.start - b.start);

    // 종류별 첫 일치
    const seen = new Set<string>();
    const chosen: RuleMatch[] = [];
    for (const m of kept) {
      if (seen.has(m.kind)) continue;
      seen.add(m.kind);
      chosen.push(m);
    }

    if (chosen.length === 0) return fallback;

    let title = "";
    let cursor = 0;
    for (const m of chosen) {
      title += text.slice(cursor, m.start) + " ";
      cursor = m.end;
    }
    title = cleanTitle(title + text.slice(cursor));
    if (title === "") return fallback;

    const tokens: QuickInputToken[] = chosen.map((m) => ({
      kind: m.kind,
      start: m.start,
      end: m.end,
      label: m.label,
    }));

    return { title, tokens, ...resolveTokens(chosen, now, options) };
  };
