import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ViewSwitch, type TodoView } from "../viewSwitch";

const renderAt = (url: string, current: TodoView) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ViewSwitch current={current} />
    </MemoryRouter>,
  );

describe("ViewSwitch 목록 ↔ 보드 전환", () => {
  it("현재 보기만 aria-current=page로 표시한다", () => {
    renderAt("/board", "board");
    expect(screen.getByRole("link", { name: "보드" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "목록" })).not.toHaveAttribute("aria-current");
  });

  it("검색어·우선순위는 옮기고, 목록 전용 탭(tab)은 버린다", () => {
    renderAt("/todo?q=%EB%B3%B4%EA%B3%A0%EC%84%9C&p=high,low&tab=done", "list");
    const href = screen.getByRole("link", { name: "보드" }).getAttribute("href") ?? "";
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe("/board");
    expect(url.searchParams.get("q")).toBe("보고서");
    expect(url.searchParams.get("p")).toBe("high,low");
    expect(url.searchParams.has("tab")).toBe(false);
  });

  it("필터가 없으면 쿼리 없이 이동한다", () => {
    renderAt("/board", "board");
    expect(screen.getByRole("link", { name: "목록" })).toHaveAttribute("href", "/todo");
  });
});
