import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Keyboard, Platform, StyleSheet } from "react-native";

// FullWindowOverlay는 iOS 네이티브 뷰다. 어디에 그렸는지만 구분되면 된다.
jest.mock("react-native-screens", () => {
  const { View } = require("react-native");
  return {
    FullWindowOverlay: ({ children }: { children: React.ReactNode }) => <View testID="window-overlay">{children}</View>,
  };
});

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

import { ConfirmProvider, useConfirm, type ConfirmContextValue } from "../ConfirmProvider";

let confirm: ConfirmContextValue;
const Capture = () => {
  confirm = useConfirm();
  return null;
};
const renderProvider = () =>
  render(
    <ConfirmProvider>
      <Capture />
    </ConfirmProvider>,
  );
const show = (...args: Parameters<ConfirmContextValue["show"]>) => act(async () => confirm.show(...args));
const labels = () => screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);
const setFontScale = (fontScale: number) => {
  mockFontScale = fontScale;
};

describe("ConfirmProvider", () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
    setFontScale(1);
  });
  afterEach(() => {
    Platform.OS = originalOS;
    jest.restoreAllMocks();
  });

  const cancel = jest.fn();
  const remove = jest.fn();
  const twoButtons = [
    { text: "취소", style: "cancel" as const, onPress: cancel },
    { text: "삭제", style: "destructive" as const, onPress: remove },
  ];
  beforeEach(() => {
    cancel.mockClear();
    remove.mockClear();
  });

  it("제목·본문·버튼을 창 맨 위에 보여 주고 키보드를 내린다", async () => {
    await renderProvider();
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    expect(screen.getByTestId("window-overlay")).toBeTruthy();
    expect(screen.getByRole("header", { name: "할 일 삭제" })).toBeTruthy();
    expect(screen.getByText("삭제할까요?")).toBeTruthy();
    expect(labels()).toEqual(["취소", "삭제"]);
    expect(Keyboard.dismiss).toHaveBeenCalled();
  });

  it("누른 버튼의 동작만 실행하고 닫는다", async () => {
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    await fireEvent.press(screen.getByText("삭제"));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.queryByText("할 일 삭제")).toBeNull();
  });

  it("onPress가 없는 버튼은 닫기만 한다", async () => {
    await renderProvider();
    await show("로그아웃", undefined, [{ text: "취소", style: "cancel" }, { text: "로그아웃", onPress: remove }]);
    await fireEvent.press(screen.getByText("취소"));
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
    expect(remove).not.toHaveBeenCalled();
  });

  it("닫히기 전에 연달아 눌러도 한 번만 실행한다", async () => {
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    const { onClick } = screen.getByRole("button", { name: "삭제" }).props;
    await act(async () => {
      const event = { nativeEvent: {}, stopPropagation: () => {}, persist: () => {} };
      onClick(event);
      onClick(event);
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("같은 창을 연달아 띄우면 하나만 뜬다", async () => {
    await renderProvider();
    await act(async () => {
      confirm.show("할 일 삭제", "삭제할까요?", twoButtons);
      confirm.show("할 일 삭제", "삭제할까요?", twoButtons);
    });
    await fireEvent.press(screen.getByText("취소"));
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  });

  it("다른 창이 떠 있으면 앞 창이 닫힌 뒤에 뜬다", async () => {
    await renderProvider();
    await show("첫 창", undefined, twoButtons);
    await show("둘째 창", undefined, twoButtons);
    expect(screen.queryByText("둘째 창")).toBeNull();
    await fireEvent.press(screen.getByText("취소"));
    expect(screen.queryByText("첫 창")).toBeNull();
    expect(screen.getByText("둘째 창")).toBeTruthy();
  });

  it("버튼 동작 안에서 다음 창을 띄울 수 있다", async () => {
    await renderProvider();
    await show("첫 창", undefined, [{ text: "다음", onPress: () => confirm.show("둘째 창", undefined, twoButtons) }]);
    await fireEvent.press(screen.getByText("다음"));
    expect(screen.getByText("둘째 창")).toBeTruthy();
  });

  it("버튼이 3개면 세로로 놓고 취소를 맨 아래에 둔다", async () => {
    await renderProvider();
    await show("회원 탈퇴", "안내", [
      { text: "취소", style: "cancel" },
      { text: "구독 관리" },
      { text: "탈퇴하기", style: "destructive" },
    ]);
    expect(labels()).toEqual(["구독 관리", "탈퇴하기", "취소"]);
  });

  it("글자를 크게 쓰면 버튼 2개도 세로로 놓는다", async () => {
    setFontScale(1.6);
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    expect(labels()).toEqual(["삭제", "취소"]);
  });

  it("VoiceOver의 닫기 제스처는 취소다", async () => {
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    await act(async () => screen.getByTestId("confirm-dialog").props.onAccessibilityEscape());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  });

  it("바깥을 눌러도 닫히지 않는다", async () => {
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    await fireEvent.press(screen.getByTestId("confirm-overlay"));
    expect(screen.getByTestId("confirm-dialog")).toBeTruthy();
  });

  it("Android에서는 Modal로 띄우고 뒤로 가기는 취소다", async () => {
    Platform.OS = "android";
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    expect(screen.queryByTestId("window-overlay")).toBeNull();
    await fireEvent(screen.getByTestId("confirm-modal"), "requestClose");
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("되돌릴 수 없는 버튼은 빨강, 나머지는 초록이다", async () => {
    await renderProvider();
    await show("창", undefined, [{ text: "적용" }, { text: "삭제", style: "destructive" }]);
    const color = (name: string) =>
      StyleSheet.flatten(screen.getByRole("button", { name }).props.style).backgroundColor;
    expect(color("삭제")).toBe("#BE3433");
    expect(color("적용")).not.toBe(color("삭제"));
  });

  it("버튼을 생략하면 확인 하나만 보이고 누르면 닫힌다", async () => {
    await renderProvider();
    await show("탈퇴 실패", "다시 시도해 주세요.");
    expect(labels()).toEqual(["확인"]);
    await fireEvent.press(screen.getByText("확인"));
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  });

  it("확인만 있는 창은 Android 뒤로 가기로도 닫힌다", async () => {
    Platform.OS = "android";
    await renderProvider();
    await show("탈퇴 실패", "다시 시도해 주세요.");
    await fireEvent(screen.getByTestId("confirm-modal"), "requestClose");
    expect(screen.queryByTestId("confirm-dialog")).toBeNull();
  });

  it("cancelChoices는 떠 있거나 기다리는 선택 창을 취소로 닫고 안내는 남긴다", async () => {
    await renderProvider();
    await show("할 일 삭제", "삭제할까요?", twoButtons);
    await show("로그아웃", "로그아웃할까요?", twoButtons);
    await show("정리 실패", "목록을 확인해주세요");
    await act(async () => confirm.cancelChoices());
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(remove).not.toHaveBeenCalled();
    expect(screen.queryByText("로그아웃")).toBeNull();
    expect(screen.getByText("정리 실패")).toBeTruthy();
  });

  describe("계정이 바뀔 때", () => {
    const ui = (uid: string | null) => (
      <ConfirmProvider uid={uid}>
        <Capture />
      </ConfirmProvider>
    );

    it.each([null, "u2"])("u1에서 %s(으)로 바뀌면 선택 창은 닫고 확인만 있는 안내는 남긴다", async (next) => {
      const { rerender } = await render(ui("u1"));
      await show("할 일 삭제", "삭제할까요?", twoButtons);
      await show("탈퇴 실패", "일부만 처리됐어요.");
      await rerender(ui(next));
      expect(screen.queryByText("할 일 삭제")).toBeNull();
      expect(screen.getByText("탈퇴 실패")).toBeTruthy();
      expect(remove).not.toHaveBeenCalled();
    });

    it("로그인하는 순간 띄운 안내는 그대로 남는다", async () => {
      const { rerender } = await render(ui(null));
      await show("로그인 방법 연결", "이제 둘 다로 로그인할 수 있어요");
      await rerender(ui("u1"));
      expect(screen.getByText("로그인 방법 연결")).toBeTruthy();
    });
  });
});
