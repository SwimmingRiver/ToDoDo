import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { setupUser } from "@/test/setupUser";
import Header from "../header";

vi.mock("@/features/auth/context/useAuth", () => ({
  useAuth: () => ({ user: null }),
}));

// 헤더 오른쪽 메뉴들은 각자 데이터·포털을 쓰므로 여기서는 자리만 차지하게 한다.
vi.mock("@/layouts/notificationMenu/notificationMenu", () => ({ default: () => null }));
vi.mock("@/layouts/themeMenu/themeMenu", () => ({ default: () => null }));
vi.mock("@/layouts/profileMenu/profileMenu", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/layouts/userAvatar/accountAvatar", () => ({ default: () => null }));

const renderHeader = (props: { isSidebarOpen: boolean; onSidebarToggle?: () => void }) =>
  render(
    <MemoryRouter>
      <Header
        onMenuOpen={vi.fn()}
        onDeleteAccountClick={vi.fn()}
        onSidebarToggle={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );

describe("Header 사이드바 토글", () => {
  it("로고 왼쪽에 사이드바 토글 버튼이 있다(콘텐츠와 겹치지 않는 헤더 안)", () => {
    renderHeader({ isSidebarOpen: true });

    const toggle = screen.getByRole("button", { name: "사이드바 닫기" });
    const title = screen.getByText("ToDoDo");
    // 문서 순서상 토글이 로고보다 앞(왼쪽)에 와야 한다.
    expect(
      toggle.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("aria-controls", "app-sidebar");
  });

  it("사이드바가 접혀 있으면 '사이드바 열기'로 읽히고 aria-expanded=false다", () => {
    renderHeader({ isSidebarOpen: false });

    const toggle = screen.getByRole("button", { name: "사이드바 열기" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("누르면 onSidebarToggle이 호출된다", async () => {
    const user = setupUser();
    const onSidebarToggle = vi.fn();
    renderHeader({ isSidebarOpen: true, onSidebarToggle });

    await user.click(screen.getByRole("button", { name: "사이드바 닫기" }));

    expect(onSidebarToggle).toHaveBeenCalledTimes(1);
  });
});
