import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { setupUser } from "@/test/setupUser";
import { DEFAULT_ENTITLEMENT, type Entitlement } from "@/features/entitlement/types";
import ProfileMenu from "../profileMenu";

const entitlement = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/features/entitlement/hooks/useEntitlement", () => ({ useEntitlement: () => entitlement }));
vi.mock("@/features/billing/config", () => ({ BILLING_ENABLED: true }));
vi.mock("@/features/auth/context/useAuth", () => ({
  useAuth: () => ({ user: { displayName: "도도" }, logout: vi.fn() }),
}));

const openMenu = async (data: Entitlement | undefined) => {
  entitlement.data = data;
  const user = setupUser();
  render(
    <MemoryRouter>
      <ProfileMenu onDeleteAccountClick={vi.fn()}>프로필</ProfileMenu>
    </MemoryRouter>,
  );
  await user.click(screen.getByText("프로필"));
};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 - 60_000).toISOString();

describe("프로필 메뉴의 프리미엄 상태", () => {
  it("체험 중이면 남은 날을 보여준다", async () => {
    await openMenu({ ...DEFAULT_ENTITLEMENT, status: "trialing", premiumUntil: inDays(3) });
    expect(screen.getByText("체험 3일 남음")).toBeInTheDocument();
  });

  it("무료이거나 아직 읽는 중이면 '프리미엄'만 보여준다", async () => {
    await openMenu(undefined);
    expect(screen.getByText("프리미엄").parentElement).toHaveTextContent(/^프리미엄$/);
  });
});
