import { describe, expect, it } from "vitest";
import { absorbParticle, isWordEnd, isWordStart } from "../boundaries";

describe("boundaries", () => {
  it("isWordStart: 문자열 시작·공백·기호 뒤는 단어 시작", () => {
    expect(isWordStart("내일", 0)).toBe(true);
    expect(isWordStart("a 내일", 2)).toBe(true);
    expect(isWordStart("(내일", 1)).toBe(true);
  });
  it("isWordStart: 한글·영문·숫자가 앞에 있으면 아니다", () => {
    expect(isWordStart("모내일", 1)).toBe(false);
    expect(isWordStart("a내일", 1)).toBe(false);
    expect(isWordStart("3내일", 1)).toBe(false);
  });
  it("isWordEnd: 문자열 끝·공백·기호 앞은 단어 끝", () => {
    expect(isWordEnd("내일", 2)).toBe(true);
    expect(isWordEnd("내일 회의", 2)).toBe(true);
    expect(isWordEnd("내일,", 2)).toBe(true);
  });
  it("isWordEnd: 한글·영문·숫자가 뒤에 있으면 아니다", () => {
    expect(isWordEnd("내일부터", 2)).toBe(false);
    expect(isWordEnd("내일a", 2)).toBe(false);
    expect(isWordEnd("내일3", 2)).toBe(false);
  });
  it("absorbParticle: 단독 '에'는 흡수, '에어컨'의 '에'는 흡수하지 않는다", () => {
    expect(absorbParticle("내일에 회의", 2)).toBe(3);
    expect(absorbParticle("내일에", 2)).toBe(3);
    expect(absorbParticle("내일에어컨", 2)).toBe(2);
    expect(absorbParticle("내일 회의", 2)).toBe(2);
  });
});
