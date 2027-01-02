import { describe, expect, it } from "@jest/globals";
import { isHorizontalMove, swipeDirection } from "../swipe";

describe("swipeDirection", () => {
  it("왼쪽으로 50pt 이상 → 다음 주, 오른쪽 → 이전 주", () => {
    expect(swipeDirection(-60, 10)).toBe(1);
    expect(swipeDirection(60, 10)).toBe(-1);
  });
  it("짧거나 세로가 더 큰 움직임은 무시", () => {
    expect(swipeDirection(-40, 0)).toBe(0);
    expect(swipeDirection(-60, 80)).toBe(0);
  });
});

describe("isHorizontalMove", () => {
  it("조금만 움직여도 가로가 뚜렷하면 밀기로 본다", () => {
    expect(isHorizontalMove(-12, 4)).toBe(true);
    expect(isHorizontalMove(12, -4)).toBe(true);
  });
  it("너무 짧거나 비스듬하거나 세로면 스크롤에 맡긴다", () => {
    expect(isHorizontalMove(6, 0)).toBe(false);
    expect(isHorizontalMove(12, 10)).toBe(false);
    expect(isHorizontalMove(3, 30)).toBe(false);
  });
});
