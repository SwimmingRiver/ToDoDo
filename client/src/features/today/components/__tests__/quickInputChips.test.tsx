import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import type { QuickInputToken } from "@tododo/core/dist/quickInput/index.js";
import { setupUser } from "@/test/setupUser";
import QuickInputChips from "../quickInputChips";

const dateToken: QuickInputToken = { kind: "date", start: 0, end: 2, label: "내일 · 12월 20일 (일)" };
const timeToken: QuickInputToken = { kind: "time", start: 3, end: 8, label: "오후 3:00" };
const recToken: QuickInputToken = { kind: "recurrence", start: 9, end: 11, label: "매일" };

const setup = (props: Partial<React.ComponentProps<typeof QuickInputChips>> = {}) => {
  const onCancel = vi.fn();
  const onRestore = vi.fn();
  const utils = render(
    <QuickInputChips
      tokens={[dateToken, timeToken]}
      hasDisabled={false}
      onCancel={onCancel}
      onRestore={onRestore}
      {...props}
    />,
  );
  return { onCancel, onRestore, ...utils };
};

describe("QuickInputChips", () => {
  it("토큰마다 라벨과 종류별 취소 버튼을 보여준다", () => {
    setup({ tokens: [dateToken, timeToken, recToken] });
    expect(screen.getByText("내일 · 12월 20일 (일)")).toBeInTheDocument();
    expect(screen.getByText("오후 3:00")).toBeInTheDocument();
    expect(screen.getByText("매일")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "시간 인식 취소" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "반복 인식 취소" })).toBeInTheDocument();
  });

  it("×를 클릭하면 해당 종류로 onCancel을 부른다", async () => {
    const user = setupUser();
    const { onCancel } = setup();
    await user.click(screen.getByRole("button", { name: "날짜 인식 취소" }));
    expect(onCancel).toHaveBeenCalledWith("date");
  });

  it("키보드 Tab 후 Enter/Space로도 취소된다", async () => {
    const user = setupUser();
    const { onCancel } = setup();
    await user.tab();
    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onCancel).toHaveBeenLastCalledWith("date");
    await user.tab();
    expect(screen.getByRole("button", { name: "시간 인식 취소" })).toHaveFocus();
    await user.keyboard(" ");
    expect(onCancel).toHaveBeenLastCalledWith("time");
  });

  it("hasDisabled일 때만 '되돌린 칩 다시 켜기'를 보여주고 클릭하면 onRestore", async () => {
    const user = setupUser();
    const { onRestore, rerender, onCancel } = setup();
    expect(screen.queryByRole("button", { name: "되돌린 칩 다시 켜기" })).toBeNull();
    rerender(<QuickInputChips tokens={[]} hasDisabled onCancel={onCancel} onRestore={onRestore} />);
    const restore = screen.getByRole("button", { name: "되돌린 칩 다시 켜기" });
    expect(restore).toHaveAttribute("type", "button");
    await user.click(restore);
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("토큰이 없고 hasDisabled도 false면 아무것도 렌더하지 않는다", () => {
    const { container } = setup({ tokens: [] });
    expect(container).toBeEmptyDOMElement();
  });

  describe("aria-live 안내", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("입력이 멈춘 뒤(600ms) 인식 결과를 요약하고 토큰이 없으면 비운다", () => {
      vi.useFakeTimers();
      const { container, rerender, onCancel, onRestore } = setup();
      const live = () => container.querySelector('[aria-live="polite"]');
      // 칩은 바로 보이지만 안내는 아직 읽지 않는다
      expect(screen.getByText("오후 3:00")).toBeInTheDocument();
      expect(live()).toBeEmptyDOMElement();
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(live()).toHaveTextContent("날짜 내일 · 12월 20일 (일), 시간 오후 3:00로 인식했어요");

      rerender(<QuickInputChips tokens={[]} hasDisabled onCancel={onCancel} onRestore={onRestore} />);
      act(() => {
        vi.advanceTimersByTime(600);
      });
      expect(live()).toBeEmptyDOMElement();
    });

    it("600ms 안에 연달아 바뀌면 마지막 결과 한 번만 안내한다", () => {
      vi.useFakeTimers();
      const { container, rerender, onCancel, onRestore } = setup({ tokens: [dateToken] });
      const live = () => container.querySelector('[aria-live="polite"]');
      act(() => {
        vi.advanceTimersByTime(400);
      });
      rerender(
        <QuickInputChips tokens={[dateToken, timeToken]} hasDisabled={false} onCancel={onCancel} onRestore={onRestore} />,
      );
      act(() => {
        vi.advanceTimersByTime(400);
      });
      // 처음 토큰 기준으로는 600ms가 지났지만, 바뀐 뒤 600ms가 안 됐으므로 아직 비어 있다
      expect(live()).toBeEmptyDOMElement();
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(live()).toHaveTextContent("날짜 내일 · 12월 20일 (일), 시간 오후 3:00로 인식했어요");
    });
  });
});
