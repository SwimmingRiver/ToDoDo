import { afterEach, beforeEach, describe, it, expect, jest } from "@jest/globals";
import { Platform } from "react-native";

const mockSetHandler = jest.fn<(messaging: unknown, handler: (message: unknown) => Promise<unknown>) => void>();
const mockGetMessaging = jest.fn(() => ({}));
jest.mock("@react-native-firebase/messaging", () => ({
  getMessaging: () => mockGetMessaging(),
  setBackgroundMessageHandler: (messaging: unknown, handler: (message: unknown) => Promise<unknown>) =>
    mockSetHandler(messaging, handler),
}));

import { registerBackgroundMessageHandler } from "../push/backgroundHandler";

// 안드로이드는 앱이 백그라운드·종료 상태일 때 FCM 메시지마다 헤드리스 JS를 깨운다. 핸들러가 없으면
// 매번 "No background message handler" 경고가 난다. 알림 표시는 FCM SDK가 하므로 할 일은 없다.
describe("registerBackgroundMessageHandler", () => {
  let restore: { restore: () => void };
  beforeEach(() => {
    mockSetHandler.mockReset();
    mockGetMessaging.mockReset().mockReturnValue({});
    restore = jest.replaceProperty(Platform, "OS", "android");
  });
  afterEach(() => restore.restore());

  it("안드로이드에서 아무것도 하지 않는 백그라운드 메시지 핸들러를 등록한다", async () => {
    registerBackgroundMessageHandler();
    expect(mockSetHandler).toHaveBeenCalledTimes(1);
    await expect(mockSetHandler.mock.calls[0][1]({})).resolves.toBeUndefined();
  });

  it("iOS에서는 등록하지 않는다(헤드리스 실행이 없다)", () => {
    restore.restore();
    restore = jest.replaceProperty(Platform, "OS", "ios");
    registerBackgroundMessageHandler();
    expect(mockGetMessaging).not.toHaveBeenCalled();
  });

  // 앱 등록 전(Sentry 초기화 전)에 불리므로 던지면 첫 화면 전에 앱이 죽는다.
  it("Firebase 초기화 오류가 나도 던지지 않는다", () => {
    mockGetMessaging.mockImplementation(() => {
      throw new Error("No Firebase App");
    });
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => registerBackgroundMessageHandler()).not.toThrow();
    warn.mockRestore();
  });
});
