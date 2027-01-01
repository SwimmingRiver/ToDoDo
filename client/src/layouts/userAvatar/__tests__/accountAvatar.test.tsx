import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import AccountAvatar from "../accountAvatar";

const premium = vi.hoisted(() => ({ isPremium: false }));
vi.mock("@/features/entitlement/hooks/useIsPremium", () => ({
  useIsPremium: () => ({ ...premium, isLoading: false }),
}));

const user = { displayName: "도도", email: null, photoURL: null };

describe("AccountAvatar", () => {
  it("프리미엄이면 아바타에 왕관 표시를 붙인다", () => {
    premium.isPremium = true;
    render(<AccountAvatar user={user} size={24} />);
    expect(screen.getByText("도")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "프리미엄 이용 중" })).toBeInTheDocument();
  });

  it("무료이면 붙이지 않는다", () => {
    premium.isPremium = false;
    render(<AccountAvatar user={user} size={24} />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
