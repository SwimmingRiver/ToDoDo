import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { setupUser } from "@/test/setupUser";
import { PREMIUM_BENEFITS, PREMIUM_MONTHLY_PRICE_LABEL } from "@/features/billing/config";
import { APP_STORE_LINK_OPENS_AT } from "../../config";
import PricingSection from "../pricingSection";

const setNow = (iso: string, offsetMs: number) =>
  vi.setSystemTime(new Date(new Date(iso).getTime() + offsetMs));

const billing = vi.hoisted(() => ({ enabled: true }));
vi.mock("@/features/billing/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/billing/config")>();
  return {
    ...actual,
    get BILLING_ENABLED() {
      return billing.enabled;
    },
  };
});

const renderSection = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<PricingSection />} />
        <Route path="/login" element={<div>로그인 화면</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("PricingSection", () => {
  beforeEach(() => {
    billing.enabled = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    setNow(APP_STORE_LINK_OPENS_AT, -1);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("#pricing 앵커를 가진다", () => {
    const { container } = renderSection();
    expect(container.querySelector("section#pricing")).not.toBeNull();
  });

  it("프리미엄 카드는 공유 가격·혜택과 체험 조건을 보여준다", () => {
    renderSection();
    const premium = screen.getByRole("article", { name: "프리미엄" });
    expect(within(premium).getByText(PREMIUM_MONTHLY_PRICE_LABEL)).toBeInTheDocument();
    expect(within(premium).getByText("부가세 포함")).toBeInTheDocument();
    for (const { title } of PREMIUM_BENEFITS) {
      expect(within(premium).getByText(title)).toBeInTheDocument();
    }
    expect(within(premium).getByText("카드 등록 없이 · 계정당 1회")).toBeInTheDocument();
  });

  it("앱 공개 시각부터 웹 체험과 앱 체험(스토어 자동 결제) 조건을 나눠 보여준다", () => {
    setNow(APP_STORE_LINK_OPENS_AT, 0);
    renderSection();
    const premium = screen.getByRole("article", { name: "프리미엄" });
    expect(within(premium).queryByText("카드 등록 없이 · 계정당 1회")).toBeNull();
    expect(within(premium).getByText(/웹 체험은 카드 등록 없이/)).toBeInTheDocument();
    expect(within(premium).getByText(/앱 체험은 App Store 무료 체험.*해지하지 않으면 월 구독이 시작/)).toBeInTheDocument();
    expect(within(premium).getByText("체험은 웹·앱 합쳐 계정당 1회")).toBeInTheDocument();
  });

  it("무료 카드는 0원과 무료 기능을 보여준다", () => {
    renderSection();
    const free = screen.getByRole("article", { name: "무료" });
    expect(within(free).getByText("0원")).toBeInTheDocument();
    expect(within(free).getByText("마감 알림")).toBeInTheDocument();
  });

  it.each(["무료로 시작하기", "7일 무료 체험 시작하기"])("%s 버튼은 /login으로 간다", async (name) => {
    const user = setupUser();
    renderSection();
    await user.click(screen.getByRole("button", { name }));
    expect(screen.getByText("로그인 화면")).toBeInTheDocument();
  });

  describe("결제가 아직 열리지 않았을 때(BILLING_ENABLED=false)", () => {
    beforeEach(() => {
      billing.enabled = false;
    });

    it("가격·혜택은 그대로 보여준다(Paddle 심사 요건)", () => {
      renderSection();
      const premium = screen.getByRole("article", { name: "프리미엄" });
      expect(within(premium).getByText(PREMIUM_MONTHLY_PRICE_LABEL)).toBeInTheDocument();
      for (const { title } of PREMIUM_BENEFITS) {
        expect(within(premium).getByText(title)).toBeInTheDocument();
      }
    });

    it("프리미엄 버튼은 '곧 출시'로 비활성화되고 체험 안내 대신 준비 중 안내를 보여준다", () => {
      renderSection();
      const premium = screen.getByRole("article", { name: "프리미엄" });
      expect(within(premium).getByRole("button", { name: "곧 출시" })).toBeDisabled();
      expect(within(premium).queryByRole("button", { name: "7일 무료 체험 시작하기" })).toBeNull();
      expect(within(premium).queryByText("카드 등록 없이 · 계정당 1회")).toBeNull();
      expect(within(premium).getByText("결제 준비가 끝나면 바로 열려요")).toBeInTheDocument();
    });

    it("무료로 시작하기 버튼은 여전히 /login으로 간다", async () => {
      const user = setupUser();
      renderSection();
      await user.click(screen.getByRole("button", { name: "무료로 시작하기" }));
      expect(screen.getByText("로그인 화면")).toBeInTheDocument();
    });
  });

  it("환불 정책 링크와 Paddle 안내가 있다", () => {
    renderSection();
    expect(screen.getByRole("link", { name: "환불 정책" })).toHaveAttribute("href", "/refund");
    expect(screen.getByText("웹 결제는 Paddle이 처리합니다")).toBeInTheDocument();
  });
});
