import { describe, it, expect } from "vitest";
import { createParser } from "../engine";
import type { Rule, RuleMatch, QuickInputKind } from "../types";
import { makeNow } from "./testNow";

const wordRule = (kind: QuickInputKind, words: string[]): Rule => ({
  kind,
  find(text) {
    const out: RuleMatch[] = [];
    for (const w of words) {
      let i = text.indexOf(w);
      while (i !== -1) {
        out.push({
          kind,
          start: i,
          end: i + w.length,
          value: { kind: "date", date: new Date(2000, 0, 1), until: false } as RuleMatch["value"],
          label: w,
        });
        i = text.indexOf(w, i + 1);
      }
    }
    return out;
  },
});

const now = makeNow();
const parse = createParser([wordRule("date", ["내일", "모레"])]);

describe("createParser", () => {
  it("일치 구간을 뺀 제목과 토큰을 돌려준다", () => {
    const r = parse("내일 보고서", now);
    expect(r.title).toBe("보고서");
    expect(r.tokens[0]).toEqual({ kind: "date", start: 0, end: 2, label: "내일" });
  });

  it("중간 구간을 빼도 공백을 정리한다", () => {
    expect(parse("보고서 내일 작성", now).title).toBe("보고서 작성");
  });

  it("겹치면 긴 일치만 남는다", () => {
    const p = createParser([wordRule("date", ["ab", "abc"])]);
    const r = p("abc 회의", now);
    expect(r.tokens).toHaveLength(1);
    expect(r.tokens[0].end - r.tokens[0].start).toBe(3);
    expect(r.title).toBe("회의");
  });

  it("같은 종류가 둘이면 첫 일치만 칩이 된다", () => {
    const r = parse("내일 모레 회의", now);
    expect(r.tokens).toHaveLength(1);
    expect(r.title).toBe("모레 회의");
  });

  it("disabled 종류는 칩이 되지 않는다", () => {
    const r = parse("내일 보고서", now, { disabled: new Set(["date"]) });
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("내일 보고서");
  });

  it("겹치는 다른 종류가 disabled면 그 일치는 겹침 경쟁에서 빠진다", () => {
    const rules = [wordRule("date", ["ab"]), wordRule("recurrence", ["abc"])];
    const p = createParser(rules);
    const all = p("abc 회의", now);
    expect(all.tokens.map((t) => t.kind)).toEqual(["recurrence"]);
    const off = p("abc 회의", now, { disabled: new Set(["recurrence"]) });
    expect(off.tokens.map((t) => t.kind)).toEqual(["date"]);
    expect(off.tokens[0].end).toBe(2);
    expect(off.title).toBe("c 회의");
  });

  it("제목이 비면 토큰을 버리고 원문을 제목으로 쓴다", () => {
    const r = parse("내일", now);
    expect(r.tokens).toEqual([]);
    expect(r.title).toBe("내일");
  });

  it("빈 입력과 공백 입력은 throw 없이 빈 제목", () => {
    for (const s of ["", "   "]) {
      const r = parse(s, now);
      expect(r.title).toBe("");
      expect(r.tokens).toEqual([]);
    }
  });

  it("tokens는 start 오름차순", () => {
    const p = createParser([wordRule("time", ["3시"]), wordRule("date", ["내일"])]);
    const r = p("3시 회의 내일", now);
    expect(r.tokens.map((t) => t.start)).toEqual([0, "3시 회의 내일".indexOf("내일")]);
  });

  it("선택된 일치 값을 resolve에 넘긴다", () => {
    const r = parse("내일 보고서", now);
    expect([r.startAt, r.dueAt, r.recurrence]).toEqual([new Date(2000, 0, 1), null, null]);
  });
});
