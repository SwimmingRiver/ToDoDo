import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { Platform } from "react-native";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

const mockConfirm = jest.fn<ConfirmContextValue["show"]>();
jest.mock("../../shared/ui/confirm/ConfirmProvider", () => ({
  useConfirm: () => ({ show: (...args: Parameters<ConfirmContextValue["show"]>) => mockConfirm(...args) }),
}));

const mockIsAvailableAsync = jest.fn<() => Promise<boolean>>();
// 네이티브 버튼 대신 누를 수 있는 가짜 버튼
jest.mock("expo-apple-authentication", () => {
  const { Pressable, Text } = jest.requireActual<typeof import("react-native")>("react-native");
  return {
    isAvailableAsync: () => mockIsAvailableAsync(),
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel="Apple로 로그인" onPress={onPress}>
        <Text>Apple로 로그인</Text>
      </Pressable>
    ),
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
    AppleAuthenticationButtonStyle: { BLACK: 2 },
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  };
});
jest.mock("expo-crypto", () => ({}));
jest.mock("firebase/auth", () => ({}));
jest.mock("../../firebase", () => ({ auth: {} }));

const mockSignInWithGoogle = jest.fn<() => Promise<unknown>>();
jest.mock("../../auth/googleSignIn", () => ({ signInWithGoogle: () => mockSignInWithGoogle() }));

// 버튼 표시 조건(isAppleSignInAvailable)은 실제 코드를 쓴다.
const mockSignInWithApple = jest.fn<() => Promise<unknown>>();
jest.mock("../../auth/appleSignIn", () => ({
  ...jest.requireActual<Record<string, unknown>>("../../auth/appleSignIn"),
  signInWithApple: () => mockSignInWithApple(),
}));

const mockConsumeLinkedNotice = jest.fn<(user: unknown) => Promise<boolean>>();
jest.mock("../../auth/linkedNotice", () => ({ consumeLinkedNotice: (user: unknown) => mockConsumeLinkedNotice(user) }));

import { LoginScreen } from "../LoginScreen";

const HINT = "이전에 Google로 가입했다면 Google로 로그인해 주세요.";
const ACCOUNT_EXISTS = "이미 다른 방법으로 가입된 이메일이에요. 그 방법으로 로그인해 주세요.";
// 마지막 단어만 떨어지지 않게 문장 사이에서 줄을 나눈다(웹과 같은 위치).
const PRIVACY_NOTE = "로그인할 때는 이름과 이메일만 받아요.\n메일이나 캘린더는 보지 않아요.";
const LINKED_NOTICE = "이제 Google·Apple 둘 다로 로그인할 수 있어요";

const renderScreen = async () => {
  await render(<LoginScreen />);
  // isAppleSignInAvailable 비동기 결과 반영
  await act(async () => {});
};

describe("LoginScreen", () => {
  let restorePlatform: { restore: () => void };

  beforeEach(() => {
    restorePlatform = jest.replaceProperty(Platform, "OS", "ios");
    mockIsAvailableAsync.mockReset().mockResolvedValue(true);
    mockSignInWithGoogle.mockReset().mockResolvedValue({ user: { uid: "u1" } });
    mockSignInWithApple.mockReset().mockResolvedValue({ user: { uid: "u1" } });
    mockConsumeLinkedNotice.mockReset().mockResolvedValue(false);
    mockConfirm.mockClear();
  });

  afterEach(() => {
    restorePlatform.restore();
  });

  it("앱 이름을 제목으로, 소개말을 함께 보인다", async () => {
    await renderScreen();
    expect(screen.getByRole("header", { name: "ToDoDo" })).toBeTruthy();
    expect(screen.getByText("오늘 할 일, 도도랑 가볍게 끝내요")).toBeTruthy();
  });

  it("도도 그림은 장식이라 스크린 리더가 읽지 않는다", async () => {
    await renderScreen();
    expect(screen.getByTestId("login-dodo").props.accessible).toBe(false);
  });

  it.each([
    ["iOS", true],
    ["Apple 미지원 기기", false],
  ])("%s에서도 로그인 정보 안내를 항상 보인다", async (_label, appleAvailable) => {
    mockIsAvailableAsync.mockResolvedValue(appleAvailable);
    await renderScreen();
    expect(screen.getByText(PRIVACY_NOTE)).toBeTruthy();
  });

  it("게스트 체험 링크는 앱에 없다", async () => {
    await renderScreen();
    expect(screen.queryByText(/로그인 없이/)).toBeNull();
  });

  it("iOS에서 사용할 수 있으면 Apple 버튼과 안내 한 줄을 보인다", async () => {
    await renderScreen();
    expect(screen.getByRole("button", { name: "Apple로 로그인" })).toBeTruthy();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  describe("안드로이드(웹 흐름 Apple 버튼)", () => {
    const savedProxyUrl = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL;
    beforeEach(() => {
      restorePlatform.restore();
      restorePlatform = jest.replaceProperty(Platform, "OS", "android");
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "https://cal.example";
    });
    afterEach(() => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = savedProxyUrl;
    });

    it("안드로이드에서 콜백 서버 주소가 비면 Apple 버튼을 숨긴다", async () => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "";
      await renderScreen();
      expect(screen.queryByTestId("apple-login-android")).toBeNull();
    });

    it("안드로이드에서 Apple 버튼(role button, label 'Apple로 로그인')이 보이고 누르면 signInWithApple을 부른다", async () => {
      await renderScreen();
      // 네이티브 버튼 목이 아니라 직접 그린 버튼이어야 한다.
      expect(screen.getByTestId("apple-login-android")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Apple로 로그인" }));
      expect(mockSignInWithApple).toHaveBeenCalledTimes(1);
      expect(mockIsAvailableAsync).not.toHaveBeenCalled();
    });

    it("안드로이드 Apple 버튼을 누르면 Apple 버튼만 '로그인 중...'이 되고 구글 버튼은 문구 그대로 비활성", async () => {
      // 로그인이 끝나지 않은 동안을 보려고 결과를 붙잡아 둔다(끝에서 풀어 준다).
      let finish: (value: unknown) => void = () => {};
      mockSignInWithApple.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();
      const pressing = fireEvent.press(screen.getByRole("button", { name: "Apple로 로그인" }));
      const appleButton = await screen.findByRole("button", { name: "로그인 중..." });
      expect(appleButton.props.testID).toBe("apple-login-android");
      expect(appleButton.props.accessibilityState).toMatchObject({ disabled: true });
      const googleButton = screen.getByRole("button", { name: "Google로 로그인" });
      expect(googleButton.props.accessibilityState).toMatchObject({ disabled: true });
      expect(screen.getAllByText("로그인 중...")).toHaveLength(1);
      finish({ user: { uid: "u1" } });
      await pressing;
    });

    it("안드로이드 구글 버튼을 누르면 구글 버튼만 '로그인 중...'이 되고 Apple 버튼은 문구 그대로 비활성", async () => {
      let finish: (value: unknown) => void = () => {};
      mockSignInWithGoogle.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await renderScreen();
      const pressing = fireEvent.press(screen.getByRole("button", { name: "Google로 로그인" }));
      await screen.findByRole("button", { name: "로그인 중..." });
      const appleButton = screen.getByTestId("apple-login-android");
      expect(appleButton.props.accessibilityLabel).toBe("Apple로 로그인");
      expect(appleButton.props.accessibilityState).toMatchObject({ disabled: true });
      expect(screen.getAllByText("로그인 중...")).toHaveLength(1);
      finish({ user: { uid: "u1" } });
      await pressing;
    });

    it("안드로이드에서도 이메일 가리기 안내(APPLE_HINT)가 보인다", async () => {
      await renderScreen();
      expect(screen.getByText(HINT)).toBeTruthy();
    });
  });

  it("iOS는 기존 네이티브 AppleAuthenticationButton을 쓴다", async () => {
    await renderScreen();
    expect(screen.getByRole("button", { name: "Apple로 로그인" })).toBeTruthy();
    expect(screen.queryByTestId("apple-login-android")).toBeNull();
  });

  it("기기가 Apple 로그인을 지원하지 않으면 버튼과 안내가 없다", async () => {
    mockIsAvailableAsync.mockResolvedValue(false);
    await renderScreen();
    expect(screen.queryByRole("button", { name: "Apple로 로그인" })).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("Apple 창을 닫으면 오류 문구를 띄우지 않는다", async () => {
    mockSignInWithApple.mockRejectedValue(Object.assign(new Error("canceled"), { code: "ERR_REQUEST_CANCELED" }));
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Apple로 로그인" }));
    expect(screen.queryByText(/오류|실패|canceled/)).toBeNull();
  });

  it("다른 방법으로 가입된 이메일이면 충돌 문구를 띄운다", async () => {
    mockSignInWithApple.mockRejectedValue(
      Object.assign(new Error("exists"), { code: "auth/account-exists-with-different-credential" }),
    );
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Apple로 로그인" }));
    expect(screen.getByText(ACCOUNT_EXISTS)).toBeTruthy();
  });

  it("그 밖의 실패는 일반 오류 문구를 띄운다", async () => {
    mockSignInWithGoogle.mockRejectedValue(new Error("network"));
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Google로 로그인" }));
    expect(screen.getByText("로그인하지 못했어요. 다시 시도해주세요.")).toBeTruthy();
  });

  it("두 방법이 처음 연결되면 Apple 로그인 뒤 안내 창을 한 번 띄운다", async () => {
    mockConsumeLinkedNotice.mockResolvedValue(true);
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Apple로 로그인" }));
    expect(mockConsumeLinkedNotice).toHaveBeenCalledWith({ uid: "u1" });
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).toHaveBeenCalledWith("로그인 방법 연결", LINKED_NOTICE);
  });

  it("구글 로그인 성공에도 같은 연결 안내를 띄운다", async () => {
    mockConsumeLinkedNotice.mockResolvedValue(true);
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Google로 로그인" }));
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).toHaveBeenCalledWith("로그인 방법 연결", LINKED_NOTICE);
  });

  it("연결 안내가 필요 없으면 창을 띄우지 않는다", async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Google로 로그인" }));
    expect(mockConfirm).not.toHaveBeenCalled();
  });
});
