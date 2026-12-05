import { describe, it, expect } from "vitest";
import { isNavItemActive } from "../navActive";

describe("isNavItemActive", () => {
  it.each([
    ["/todo", "/todo", true],
    ["/todo", "/todo/abc123", true], // 상세도 목록 메뉴
    ["/todo", "/board", true], // 보드는 목록의 다른 보기
    ["/todo", "/Board", true], // NavLink처럼 대소문자 무시
    ["/todo", "/todos", false], // 접두어만 같은 다른 주소
    ["/todo", "/boards", false],
    ["/calendar", "/board", false], // 별칭은 /todo에만
    ["/today", "/todo", false],
  ])("메뉴 %s, 현재 %s → %s", (navPath, pathname, expected) => {
    expect(isNavItemActive(navPath, pathname)).toBe(expected);
  });
});
