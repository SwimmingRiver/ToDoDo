import { relabelForRecurrence } from "./labels";
import { findInvalidUntilDate, resolveTokens } from "./resolve";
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

    const titleOf = (ms: RuleMatch[]): string => {
      let title = "";
      let cursor = 0;
      for (const m of ms) {
        title += text.slice(cursor, m.start) + " ";
        cursor = m.end;
      }
      return cleanTitle(title + text.slice(cursor));
    };

    if (titleOf(chosen) === "") return fallback;

    // 기준 날짜: baseDate(없으면 now)의 로컬 날짜
    const baseSource = options?.baseDate ?? now;
    const base = new Date(baseSource.getFullYear(), baseSource.getMonth(), baseSource.getDate());

    // 반복 종료일이 시작일보다 앞서면 그 날짜 칩을 인식하지 않은 것으로 되돌리고 다시 해석한다.
    // 칩을 빼면 제목에 글자가 돌아오기만 하므로 제목이 비지 않는다.
    const invalid = findInvalidUntilDate(chosen, base);
    const final = invalid ? chosen.filter((m) => m !== invalid) : chosen;

    const hasRecurrence = final.some((m) => m.kind === "recurrence");
    const tokens: QuickInputToken[] = final.map((m) => ({
      kind: m.kind,
      start: m.start,
      end: m.end,
      label: hasRecurrence ? relabelForRecurrence(m.kind, m.label) : m.label,
    }));

    return { title: titleOf(final), tokens, ...resolveTokens(final, base) };
  };
