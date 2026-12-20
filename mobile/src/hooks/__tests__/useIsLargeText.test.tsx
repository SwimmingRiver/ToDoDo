import { renderHook } from "@testing-library/react-native";
import { describe, it, expect, jest, afterEach } from "@jest/globals";
import { Dimensions } from "react-native";
import { useIsLargeText, LARGE_TEXT_FONT_SCALE } from "../useIsLargeText";

const mockFontScale = (fontScale: number) =>
  jest.spyOn(Dimensions, "get").mockReturnValue({ width: 402, height: 874, scale: 3, fontScale });

describe("useIsLargeText", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // iOS fontScale: 기본(Large) 1.0, xLarge 1.12, xxLarge 1.24, xxxLarge 1.35, 접근성 크기는 1.65 이상.
  it("기본·한두 단계 큰 글자에서는 false다", async () => {
    mockFontScale(1.24);
    const { result } = await renderHook(() => useIsLargeText());
    expect(result.current).toBe(false);
  });

  it("가장 큰 일반 크기(xxxLarge)부터 true다", async () => {
    mockFontScale(LARGE_TEXT_FONT_SCALE);
    const { result } = await renderHook(() => useIsLargeText());
    expect(result.current).toBe(true);
  });

  it("접근성 크기에서는 true다", async () => {
    mockFontScale(2.4);
    const { result } = await renderHook(() => useIsLargeText());
    expect(result.current).toBe(true);
  });
});
