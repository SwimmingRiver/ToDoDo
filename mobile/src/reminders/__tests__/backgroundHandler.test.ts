import { describe, it, expect, jest } from "@jest/globals";

const mockSetHandler = jest.fn<(messaging: unknown, handler: (message: unknown) => Promise<unknown>) => void>();
jest.mock("@react-native-firebase/messaging", () => ({
  getMessaging: () => ({}),
  setBackgroundMessageHandler: (messaging: unknown, handler: (message: unknown) => Promise<unknown>) =>
    mockSetHandler(messaging, handler),
}));

import { registerBackgroundMessageHandler } from "../push/backgroundHandler";

// 안드로이드는 앱이 백그라운드·종료 상태일 때 FCM 메시지마다 헤드리스 JS를 깨운다. 핸들러가 없으면
// 매번 "No background message handler" 경고가 난다. 알림 표시는 FCM SDK가 하므로 할 일은 없다.
describe("registerBackgroundMessageHandler", () => {
  it("아무것도 하지 않는 백그라운드 메시지 핸들러를 등록한다", async () => {
    registerBackgroundMessageHandler();
    expect(mockSetHandler).toHaveBeenCalledTimes(1);
    await expect(mockSetHandler.mock.calls[0][1]({})).resolves.toBeUndefined();
  });
});
