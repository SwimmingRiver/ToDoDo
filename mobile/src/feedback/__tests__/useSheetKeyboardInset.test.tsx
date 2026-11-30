import { act, renderHook } from "@testing-library/react-native";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Dimensions, Keyboard, type KeyboardEvent, Platform } from "react-native";
import { useSheetKeyboardInset } from "../useSheetKeyboardInset";

type Handler = (event: KeyboardEvent) => void;

const WINDOW_HEIGHT = 874;

const keyboardEvent = (screenY: number): KeyboardEvent =>
  ({
    duration: 250,
    easing: "keyboard",
    endCoordinates: { screenX: 0, screenY, width: 402, height: WINDOW_HEIGHT - screenY },
  }) as KeyboardEvent;

describe("useSheetKeyboardInset", () => {
  const handlers: Record<string, Handler> = {};
  const originalOS = Platform.OS;

  beforeEach(() => {
    Platform.OS = "ios";
    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 402, height: WINDOW_HEIGHT, scale: 3, fontScale: 1 });
    jest.spyOn(Keyboard, "addListener").mockImplementation(((name: string, handler: Handler) => {
      handlers[name] = handler;
      return { remove: jest.fn() };
    }) as never);
  });
  afterEach(() => {
    Platform.OS = originalOS;
    jest.restoreAllMocks();
  });

  // 1.0.1 (5)·(6) 실기기에서 measureInWindow 방식은 보내기 버튼을 여전히 가렸다. Fabric의 Modal 상태에는
  // 시트 크기만 있고 화면상 위치(시트 상단 오프셋 ~60pt)가 없어, measureInWindow가 그만큼 위로 잘못 잰다.
  // 그래서 위치를 재지 않는다: iPhone pageSheet의 바닥은 화면 바닥이므로 키보드가 화면 아래에서 차지하는
  // 높이만큼 시트 아래 여백을 주면 된다.
  it("키보드가 화면 아래에서 차지하는 높이를 돌려준다(시트 위치와 무관)", async () => {
    const { result } = await renderHook(() => useSheetKeyboardInset());

    await act(async () => handlers.keyboardWillChangeFrame(keyboardEvent(566)));
    expect(result.current).toBe(WINDOW_HEIGHT - 566);

    await act(async () => handlers.keyboardWillHide(keyboardEvent(WINDOW_HEIGHT)));
    expect(result.current).toBe(0);
  });

  it("키보드가 화면 밖으로 내려가면(프레임 변경으로 숨김) 인셋은 0이다", async () => {
    const { result } = await renderHook(() => useSheetKeyboardInset());

    await act(async () => handlers.keyboardWillChangeFrame(keyboardEvent(566)));
    await act(async () => handlers.keyboardWillChangeFrame(keyboardEvent(WINDOW_HEIGHT)));
    expect(result.current).toBe(0);
  });

  it("Android에서는 adjustResize가 처리하므로 리스너를 달지 않고 0이다", async () => {
    Platform.OS = "android";
    const { result } = await renderHook(() => useSheetKeyboardInset());
    expect(Keyboard.addListener).not.toHaveBeenCalled();
    expect(result.current).toBe(0);
  });
});
