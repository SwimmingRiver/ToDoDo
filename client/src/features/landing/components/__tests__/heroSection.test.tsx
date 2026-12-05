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

  it("Apple 로그인 공개 전에는 주 버튼이 Google만 말한다", () => {
    setNow(APPLE_LOGIN_OPENS_AT, -1);
    renderHero();
    expect(screen.getByRole("button", { name: "Google로 시작하기" })).toBeInTheDocument();
  });

  it("Apple 로그인 공개 시각부터 주 버튼이 Apple도 함께 말한다", () => {
    setNow(APPLE_LOGIN_OPENS_AT, 0);
    renderHero();
    expect(screen.getByRole("button", { name: "Google·Apple로 시작하기" })).toBeInTheDocument();
  });
});
