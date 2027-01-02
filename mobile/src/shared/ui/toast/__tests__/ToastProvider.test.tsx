import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { AccessibilityInfo, Keyboard, StyleSheet } from "react-native";

// FullWindowOverlay는 iOS 네이티브 뷰다. 어디에 그렸는지만 구분되면 된다.
jest.mock("react-native-screens", () => {
  const { View } = require("react-native");
  return {
    FullWindowOverlay: ({ children, ...props }: { children: React.ReactNode }) => (
      <View testID="window-overlay" {...props}>
        {children}
      </View>
    ),
  };
});

import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNavigationContainerRef, NavigationContainer } from "@react-navigation/native";
import { ToastProvider, useToast, useToastBottomOffset, type ToastContextValue } from "../ToastProvider";

let toast: ToastContextValue;
const Capture = () => {
  toast = useToast();
  return null;
};

const renderProvider = () =>
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>,
  );
const show = (title: string, description?: string) => act(async () => toast.show(title, description));
const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe("ToastProvider", () => {
  let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;

  beforeEach(() => {
    jest.useFakeTimers();
    announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announce.mockClear();
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("제목만 있으면 3초 뒤 사라진다", async () => {
    await renderProvider();
    await show("할 일 2개를 추가했어요");
    await advance(2900);
    expect(screen.getByText("할 일 2개를 추가했어요")).toBeTruthy();
    await advance(500);
    expect(screen.queryByText("할 일 2개를 추가했어요")).toBeNull();
  });

  it("설명이 있으면 5초 동안 보인다", async () => {
    await renderProvider();
    await show("새로고침하지 못했어요", "네트워크 연결을 확인해주세요");
    await advance(4900);
    expect(screen.getByText("네트워크 연결을 확인해주세요")).toBeTruthy();
    await advance(500);
    expect(screen.queryByText("새로고침하지 못했어요")).toBeNull();
  });

  it("새 토스트가 이전 것을 대체하고, 이전 타이머가 새 토스트를 닫지 않는다", async () => {
    await renderProvider();
    await show("첫째");
    await advance(2500);
    await show("둘째");
    expect(screen.queryByText("첫째")).toBeNull();
    await advance(2000);
    expect(screen.getByText("둘째")).toBeTruthy();
  });

  it("같은 문구를 다시 띄워도 시간을 새로 잰다", async () => {
    await renderProvider();
    await show("같은 안내");
    await advance(2500);
    await show("같은 안내");
    await advance(2000);
    expect(screen.getByText("같은 안내")).toBeTruthy();
  });

  it("hide로 닫을 수 있다", async () => {
    await renderProvider();
    await show("안내");
    await act(async () => toast.hide());
    expect(screen.queryByText("안내")).toBeNull();
  });

  it("누르면 닫힌다", async () => {
    await renderProvider();
    await show("안내");
    await fireEvent.press(screen.getByRole("alert"));
    await advance(300);
    expect(screen.queryByText("안내")).toBeNull();
  });

  it("제목과 설명을 VoiceOver로 한 번 읽어 준다", async () => {
    await renderProvider();
    await show("추가하지 못했어요", "잠시 후 다시 시도해 주세요");
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("추가하지 못했어요. 잠시 후 다시 시도해 주세요");
  });

  it("열린 Modal 위에 보이도록 창 최상단에 그리고, 뒤 화면의 접근성은 막지 않는다", async () => {
    await renderProvider();
    await show("안내");
    expect(screen.getByTestId("window-overlay").props.unstable_accessibilityContainerViewIsModal).toBe(false);
  });

  it("VoiceOver가 켜져 있으면 초점을 뺏지 않게 창 최상단에 그리지 않는다", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    await renderProvider();
    await show("안내");
    expect(screen.getByText("안내")).toBeTruthy();
    expect(screen.queryByTestId("window-overlay")).toBeNull();
  });

  it("키보드가 열려 있으면 키보드 위로 올린다", async () => {
    await renderProvider();
    await show("안내");
    const closed = StyleSheet.flatten(screen.getByTestId("toast").props.style).bottom as number;
    jest.spyOn(Keyboard, "metrics").mockReturnValue({ screenX: 0, screenY: 500, width: 400, height: 336 });
    await show("안내 2");
    const open = StyleSheet.flatten(screen.getByTestId("toast").props.style).bottom as number;
    expect(open).toBeGreaterThanOrEqual(336);
    expect(open).toBeGreaterThan(closed);
  });

  it("화면 하단에 다른 안내가 있으면 그 높이만큼 올리고, 사라지면 되돌린다", async () => {
    await renderProvider();
    await show("안내");
    const bottom = () => StyleSheet.flatten(screen.getByTestId("toast").props.style).bottom as number;
    const base = bottom();
    await act(async () => toast.setBottomOffset("today", 56));
    expect(bottom()).toBe(base + 56);
    await act(async () => toast.setBottomOffset("today", 0));
    expect(bottom()).toBe(base);
  });

  it("탭을 옮기면 보고 있는 화면의 높이만 적용한다", async () => {
    const Tab = createBottomTabNavigator();
    const Today = () => {
      useToastBottomOffset(20);
      return null;
    };
    const List = () => {
      useToastBottomOffset(80);
      return null;
    };
    const Calendar = () => null;
    const navigationRef = createNavigationContainerRef<Record<string, undefined>>();
    await render(
      <ToastProvider>
        <Capture />
        <NavigationContainer ref={navigationRef}>
          <Tab.Navigator>
            <Tab.Screen name="Calendar" component={Calendar} />
            <Tab.Screen name="Today" component={Today} />
            <Tab.Screen name="List" component={List} />
          </Tab.Navigator>
        </NavigationContainer>
      </ToastProvider>,
    );
    await show("안내");
    const bottom = () => StyleSheet.flatten(screen.getByTestId("toast").props.style).bottom as number;
    const base = bottom();
    const go = (name: string) => act(async () => navigationRef.navigate(name));

    await go("List");
    expect(bottom()).toBe(base + 80);
    await go("Today");
    expect(bottom()).toBe(base + 20);
    await go("List");
    expect(bottom()).toBe(base + 80);
    await go("Calendar");
    expect(bottom()).toBe(base);
  });

  it("동작 줄이기를 켜면 움직이지 않는다", async () => {
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
    await renderProvider();
    await show("안내");
    expect(StyleSheet.flatten(screen.getByTestId("toast").props.style).transform).toBeUndefined();
  });

  describe("버튼이 있는 안내", () => {
    const showWithAction = async (onPress: () => void) => {
      await act(async () => toast.show("완료했어요", undefined, { label: "실행 취소", onPress }));
    };

    it("6초 동안 보이고, 누르면 한 번만 실행하고 닫힌다", async () => {
      await renderProvider();
      const onPress = jest.fn();
      await showWithAction(onPress);
      await advance(5900);
      const button = screen.getByRole("button", { name: "실행 취소" });
      await fireEvent.press(button);
      await fireEvent.press(button);
      expect(onPress).toHaveBeenCalledTimes(1);
      await advance(300);
      expect(screen.queryByText("완료했어요")).toBeNull();
    });

    it("누르지 않으면 6초 뒤 사라진다", async () => {
      await renderProvider();
      await showWithAction(jest.fn());
      await advance(6400);
      expect(screen.queryByText("완료했어요")).toBeNull();
    });

    it("VoiceOver가 켜져 있으면 버튼까지 옮겨 갈 수 있게 더 오래 둔다", async () => {
      jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
      await renderProvider();
      await showWithAction(jest.fn());
      await advance(15000);
      expect(screen.getByRole("button", { name: "실행 취소" })).toBeTruthy();
    });
  });
});
