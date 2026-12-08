import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useKstYesterday } from "../useKstYesterday";

describe("useKstYesterday", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 12-29 00:30 KST: 60분 여유 때문에 아직 어제는 12-27
    vi.setSystemTime(new Date("2026-12-28T15:30:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("60분 여유를 두고 KST 어제를 돌려준다", () => {
    const { result } = renderHook(() => useKstYesterday());
    expect(result.current).toBe("2026-12-27");
  });

  it("열어 둔 채 날이 바뀌면 60초 주기로 따라간다", () => {
    const { result } = renderHook(() => useKstYesterday());
    act(() => {
      vi.setSystemTime(new Date("2026-12-28T16:05:00Z")); // 12-29 01:05 KST
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe("2026-12-28");
  });

  it("창 focus 때도 다시 계산한다", () => {
    const { result } = renderHook(() => useKstYesterday());
    act(() => {
      vi.setSystemTime(new Date("2026-12-28T16:05:00Z"));
      window.dispatchEvent(new Event("focus"));
    });
    expect(result.current).toBe("2026-12-28");
  });

  it("언마운트하면 타이머와 리스너를 정리한다", () => {
    const { unmount } = renderHook(() => useKstYesterday());
    const spy = vi.spyOn(window, "removeEventListener");
    unmount();
    expect(spy).toHaveBeenCalledWith("focus", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});
