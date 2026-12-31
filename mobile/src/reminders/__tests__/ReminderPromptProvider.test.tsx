import { act, render } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { Text, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

const mockConfirm = jest.fn<ConfirmContextValue["show"]>();
jest.mock("../../shared/ui/confirm/ConfirmProvider", () => ({
  useConfirm: () => ({ show: (...args: Parameters<ConfirmContextValue["show"]>) => mockConfirm(...args) }),
}));

const NOW = new Date(2026, 10, 24, 12, 0).getTime();

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
jest.mock("../../auth/useAuthState", () => ({ useAuthState: () => ({ user: { uid: "u1" }, loading: false }) }));
jest.mock("../../shared/lib/sentry", () => ({ reportError: jest.fn() }));

let mockDefault: unknown = 30;
jest.mock("../hooks/useReminderSettings", () => ({
  useReminderDefault: () => ({ data: mockDefault }),
}));

const mockGetPermission = jest.fn<() => Promise<string>>();
const mockEnable = jest.fn<(uid: string) => Promise<string>>();
jest.mock("../push/pushClient", () => ({
  getPushPermission: () => mockGetPermission(),
  enablePushOnThisDevice: (uid: string) => mockEnable(uid),
}));

const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);


describe("ReminderPromptProvider", () => {
  let maybePrompt: () => void = () => {};

  const renderProvider = async () => {
    const { ReminderPromptProvider, useReminderPrompt } = await import("../components/ReminderPromptProvider");
    const Probe = () => {
      maybePrompt = useReminderPrompt().maybePrompt;
      return <Text>probe</Text>;
    };
    await render(
      <ReminderPromptProvider>
        <Probe />
      </ReminderPromptProvider>,
    );
  };
  const prompt = async () => {
    await act(async () => {
      maybePrompt();
    });
  };
  const buttons = () => mockConfirm.mock.calls.at(-1)?.[2] ?? [];

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    jest.setSystemTime(NOW);
    jest.clearAllMocks();
    mockDefault = 30;
    getItem.mockResolvedValue(null);
    setItem.mockResolvedValue(undefined);
    mockGetPermission.mockResolvedValue("undetermined");
    mockEnable.mockResolvedValue("granted");
    mockConfirm.mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("shows when undetermined", async () => {
    await renderProvider();
    await prompt();
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockConfirm).toHaveBeenCalledWith("마감 알림", "마감 30분 전에 알려 드릴까요?", expect.any(Array));
    expect(buttons().map((b) => b.text)).toEqual(["나중에", "켜기"]);
  });

  it("not when granted", async () => {
    mockGetPermission.mockResolvedValue("granted");
    await renderProvider();
    await prompt();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("not when denied", async () => {
    mockGetPermission.mockResolvedValue("denied");
    await renderProvider();
    await prompt();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("not when user default is off", async () => {
    mockDefault = "off";
    await renderProvider();
    await prompt();
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("uses the default setting label when the default is not loaded", async () => {
    mockDefault = undefined;
    await renderProvider();
    await prompt();
    expect(mockConfirm).toHaveBeenCalledWith("마감 알림", "마감 30분 전에 알려 드릴까요?", expect.any(Array));
  });

  it("later snoozes", async () => {
    await renderProvider();
    await prompt();
    await act(async () => {
      buttons().find((b) => b.text === "나중에")?.onPress?.();
    });
    expect(setItem).toHaveBeenCalledWith("tododo:reminderPromptSnoozedAt", String(NOW));
    expect(mockEnable).not.toHaveBeenCalled();
  });

  it("does not show within 7 days of snoozing", async () => {
    getItem.mockResolvedValue(String(NOW - (7 * 24 * 60 * 60 * 1000 - 1)));
    await renderProvider();
    await prompt();
    expect(getItem).toHaveBeenCalledWith("tododo:reminderPromptSnoozedAt");
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("shows again once 7 days have passed since snoozing", async () => {
    getItem.mockResolvedValue(String(NOW - 7 * 24 * 60 * 60 * 1000));
    await renderProvider();
    await prompt();
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows when snooze storage cannot be read", async () => {
    getItem.mockRejectedValue(new Error("storage"));
    await renderProvider();
    await prompt();
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it("enable calls enablePushOnThisDevice", async () => {
    await renderProvider();
    await prompt();
    await act(async () => {
      await buttons().find((b) => b.text === "켜기")?.onPress?.();
    });
    expect(mockEnable).toHaveBeenCalledWith("u1");
    expect(setItem).not.toHaveBeenCalled();
  });

  // 안드로이드 13+는 한 번 거절해도 다시 물을 수 있어(undetermined) 스누즈가 없으면 다음 마감 저장 때 또 묻는다.
  it.each(["undetermined", "denied"])("켜기 후 권한이 %s면 바로 다시 묻지 않도록 스누즈한다", async (result) => {
    mockEnable.mockResolvedValue(result);
    await renderProvider();
    await prompt();
    await act(async () => {
      await buttons().find((b) => b.text === "켜기")?.onPress?.();
    });
    expect(setItem).toHaveBeenCalledWith("tododo:reminderPromptSnoozedAt", String(NOW));
  });

  it("reports enable failures", async () => {
    const { reportError } = jest.requireMock("../../shared/lib/sentry") as { reportError: jest.Mock };
    const error = new Error("boom");
    mockEnable.mockRejectedValue(error);
    await renderProvider();
    await prompt();
    await act(async () => {
      await buttons().find((b) => b.text === "켜기")?.onPress?.();
    });
    expect(reportError).toHaveBeenCalledWith(error, "reminder");
  });

  it("does not stack prompts when called twice in a row", async () => {
    await renderProvider();
    await act(async () => {
      maybePrompt();
      maybePrompt();
    });
    expect(mockConfirm).toHaveBeenCalledTimes(1);
  });

  it("Android에서도 권한이 undetermined면 안내를 띄운다", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "android");
    try {
      mockGetPermission.mockResolvedValue("undetermined");
      await renderProvider();
      await prompt();
      expect(mockConfirm).toHaveBeenCalledWith("마감 알림", expect.any(String), expect.any(Array));
    } finally {
      restore.restore();
    }
  });
});
