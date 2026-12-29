import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "../landingPage";

const renderLanding = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );

describe("LandingPage", () => {
  it("헤더의 요금제 링크가 #pricing으로 간다", () => {
    renderLanding();
    expect(screen.getByRole("link", { name: "요금제" })).toHaveAttribute("href", "#pricing");
  });

  it("요금제 섹션과 마감 알림 기능 카드가 있다", () => {
    renderLanding();
    expect(screen.getByRole("heading", { level: 2, name: "요금제" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "마감 알림" })).toBeInTheDocument();
  });

  it("부제가 '오늘로 옮겨 다시 시작'을 앞세운다", () => {
    renderLanding();
    expect(screen.getByText("못 끝낸 일은 오늘로 옮겨 다시 시작해요.")).toBeInTheDocument();
  });

  it("푸터에 법적 링크가 있다", () => {
    renderLanding();
    expect(screen.getByRole("navigation", { name: "약관 및 정책" })).toBeInTheDocument();
  });
});
