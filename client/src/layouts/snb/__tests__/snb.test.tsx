import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { setupUser } from "@/test/setupUser";
import SNB from "../snb";

const renderSNB = (onFeedbackClick = vi.fn(), path = "/") => {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SNB isopen onFeedbackClick={onFeedbackClick} />
    </MemoryRouter>
  );
};

describe("SNB 컴포넌트", () => {
  it("첫 메뉴로 오늘(/today) 링크가 있어야 한다 — 하단 탭과 같은 순서", () => {
    renderSNB();

    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/today");
    expect(links[0]).toHaveTextContent("오늘");
  });

  it("사이드바 맨 하단에 의견 보내기 트리거가 있어야 한다", () => {
    renderSNB();

    expect(screen.getByText("의견 보내기")).toBeInTheDocument();
  });

  it("의견 보내기 트리거를 클릭하면 onFeedbackClick이 호출되어야 한다", async () => {
    const onFeedbackClick = vi.fn();
    const user = setupUser();
    renderSNB(onFeedbackClick);

    await user.click(screen.getByText("의견 보내기"));

    expect(onFeedbackClick).toHaveBeenCalledTimes(1);
  });

  it("사이드바 안에는 토글 버튼이 없다(헤더로 옮김 — 경계선에 걸쳐 콘텐츠를 가리던 문제)", () => {
    renderSNB();
    expect(screen.queryByRole("button", { name: /사이드바 (열기|닫기)/ })).not.toBeInTheDocument();
  });

  it("헤더 토글의 aria-controls 대상 id를 갖는다", () => {
    const { container } = renderSNB();
    expect(container.querySelector("#app-sidebar")).not.toBeNull();
  });

  it("칸반 메뉴는 없고, 보드(/board)에 있으면 목록 메뉴가 켜진다", () => {
    renderSNB(vi.fn(), "/board");

    expect(screen.queryByText("칸반")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "목록" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "캘린더" })).not.toHaveAttribute("aria-current");
  });
});
