import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { APP_STORE_LINK_OPENS_AT, APP_STORE_URL } from "../../config";
import { APPLE_LOGIN_OPENS_AT } from "@/features/auth/config";
import HeroSection from "../heroSection";

const renderHero = () => render(<HeroSection onPrimaryClick={() => {}} onSecondaryClick={() => {}} />);

const setNow = (iso: string, offsetMs: number) =>
  vi.setSystemTime(new Date(new Date(iso).getTime() + offsetMs));

describe("HeroSection", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("VITE_APPLE_LOGIN_PREVIEW", "");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("앱 공개 전에는 App Store 링크를 숨긴다(출시 전 링크는 '이용할 수 없음' 페이지)", () => {
    setNow(APP_STORE_LINK_OPENS_AT, -1);
    renderHero();
    expect(screen.queryByRole("link", { name: /App Store/ })).toBeNull();
  });

  it("앱 공개 시각부터 App Store 링크를 새 탭으로 보여준다", () => {
    setNow(APP_STORE_LINK_OPENS_AT, 0);
    renderHero();
    const link = screen.getByRole("link", { name: /App Store/ });
    expect(link).toHaveAttribute("href", APP_STORE_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it.each([
    ["Apple 로그인 공개 전", -1],
    ["Apple 로그인 공개 후", 0],
  ])("%s에도 주 버튼은 로그인 수단 없이 '시작하기'라고 말한다", (_label, offset) => {
    setNow(APPLE_LOGIN_OPENS_AT, offset);
    renderHero();
    expect(screen.getByRole("button", { name: "시작하기" })).toBeInTheDocument();
  });

  it("앱 화면 스크린샷 2장을 오늘 화면부터 설명(alt)과 함께 보여준다", () => {
    renderHero();
    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute("src", "/landing/today.webp");
    expect(images[0]).toHaveAccessibleName(/오늘 화면/);
    expect(images[1]).toHaveAttribute("src", "/landing/ai-plan.webp");
    expect(images[1]).toHaveAccessibleName(/AI 플랜/);
  });
});
