import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { Alert, Platform } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

const mockConfirm = jest.fn<ConfirmContextValue["show"]>();
jest.mock("../../shared/ui/confirm/ConfirmProvider", () => ({
  useConfirm: () => ({ show: (...args: Parameters<ConfirmContextValue["show"]>) => mockConfirm(...args) }),
}));

const mockShowToast = jest.fn();
jest.mock("../../shared/ui/toast/ToastProvider", () => ({ useToast: () => ({ show: mockShowToast }) }));

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

let mockProviderIds: string[] = ["google.com"];
jest.mock("../../auth/useAuthState", () => ({
  useAuthState: () => ({
    user: { email: "me@example.com", providerData: mockProviderIds.map((providerId) => ({ providerId })) },
    loading: false,
  }),
}));

// Apple 사용자 판별(isAppleUser)은 실제 코드를 쓰고, 네이티브·Firebase 모듈만 비운다.
jest.mock("expo-apple-authentication", () => ({}));
jest.mock("expo-crypto", () => ({}));
jest.mock("firebase/auth", () => ({}));
jest.mock("../../firebase", () => ({ auth: {} }));

const mockSignOut = jest.fn<(client: QueryClient, options?: { skipPushRelease?: boolean }) => Promise<void>>();
jest.mock("../../auth/signOut", () => ({
  signOut: (...args: [QueryClient, { skipPushRelease?: boolean }?]) => mockSignOut(...args),
}));

const mockReportError = jest.fn();
jest.mock("../../shared/lib/sentry", () => ({ reportError: (...args: unknown[]) => mockReportError(...args) }));

const mockDeleteAccount = jest.fn<(onStep?: (step: string) => void) => Promise<void>>();
jest.mock("../../account/deleteAccount", () => ({
  deleteAccount: (onStep?: (step: string) => void) => mockDeleteAccount(onStep),
  AppleRevokeError: class AppleRevokeError extends Error {},
}));

import { EMPTY_ENTITLEMENT, type EntitlementDoc } from "@tododo/core/dist/entitlement/index.js";

let mockEntitlement: EntitlementDoc | undefined;
jest.mock("../../premium/useEntitlement", () => ({ useEntitlement: () => ({ data: mockEntitlement, isLoading: false }) }));
jest.mock("../../premium/PremiumSection", () => ({ PremiumSection: () => null }));
const mockManage = jest.fn<() => Promise<void>>();
jest.mock("../../premium/iap/purchaseClient", () => ({ purchaseClient: { openManageSubscriptions: () => mockManage() } }));

const queryClient = new QueryClient();

const renderScreen = async () => {
  const { AccountScreen } = await import("../AccountScreen");
  return render(
    <QueryClientProvider client={queryClient}>
      <AccountScreen />
    </QueryClientProvider>,
  );
};

/**
 * 마지막으로 띄운 확인 창에서 label 버튼의 onPress를 누른다. waitForHandler=false면 핸들러가
 * 끝나기를 기다리지 않는다(끝나지 않는 signOut으로 "처리 중" 상태를 보는 테스트용).
 */
const pressConfirmButton = async (
  label: string,
  waitForHandler = true,
) => {
  const buttons = mockConfirm.mock.calls.at(-1)![2];
  const button = buttons.find((b) => b.text === label);
  await act(async () => {
    const result = button?.onPress?.();
    if (waitForHandler) await result;
  });
};

describe("AccountScreen", () => {
  let alertSpy: jest.SpiedFunction<typeof Alert.alert>;

  beforeEach(() => {
    mockEntitlement = undefined;
    mockProviderIds = ["google.com"];
    mockManage.mockReset().mockResolvedValue(undefined);
    mockSignOut.mockReset().mockResolvedValue(undefined);
    mockDeleteAccount.mockReset().mockResolvedValue(undefined);
    mockReportError.mockReset();
    mockConfirm.mockClear();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  it("account has link to notifications", async () => {
    await renderScreen();
    fireEvent.press(screen.getByText("알림 설정"));
    expect(mockNavigate).toHaveBeenCalledWith("Notifications");
  });

  it("로그인한 계정의 이메일을 보여준다", async () => {
    await renderScreen();

    expect(screen.getByText("me@example.com")).toBeTruthy();
  });

  it("의견 보내기를 누르면 의견 모달이 열린다", async () => {
    await renderScreen();
    expect(screen.queryByPlaceholderText("불편한 점이나 바라는 기능을 자유롭게 적어주세요.")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "의견 보내기" }));

    expect(screen.getByPlaceholderText("불편한 점이나 바라는 기능을 자유롭게 적어주세요.")).toBeTruthy();
  });

  it("로그아웃을 누르면 확인 창을 띄우고, 확인하면 signOut을 호출한다", async () => {
    await renderScreen();

    await fireEvent.press(screen.getByRole("button", { name: "로그아웃" }));
    expect(mockConfirm).toHaveBeenCalledWith("로그아웃", "로그아웃할까요?", expect.any(Array));
    expect(mockSignOut).not.toHaveBeenCalled();

    await pressConfirmButton("로그아웃");

    expect(mockSignOut).toHaveBeenCalledWith(queryClient);
  });

  it("확인 창에서 취소하면 signOut을 호출하지 않는다", async () => {
    await renderScreen();

    await fireEvent.press(screen.getByRole("button", { name: "로그아웃" }));
    await pressConfirmButton("취소");

    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("내용이 길어도 회원 탈퇴까지 닿도록 스크롤 영역 안에 둔다", async () => {
    await renderScreen();
    const scroll = within(screen.getByTestId("account-scroll"));
    for (const name of ["알림 설정", "의견 보내기", "로그아웃", "회원 탈퇴"]) {
      expect(scroll.getByRole("button", { name })).toBeTruthy();
    }
  });

  it("signOut이 실패하면 토스트를 띄우고 버튼을 다시 누를 수 있게 한다", async () => {
    mockSignOut.mockRejectedValueOnce(new Error("network"));
    await renderScreen();

    await fireEvent.press(screen.getByRole("button", { name: "로그아웃" }));
    await pressConfirmButton("로그아웃");

    expect(mockShowToast).toHaveBeenLastCalledWith("로그아웃 실패", "잠시 후 다시 시도해주세요.");
    expect(screen.getByRole("button", { name: "로그아웃" }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  it("로그아웃 처리 중에는 버튼이 비활성화된다", async () => {
    mockSignOut.mockReturnValueOnce(new Promise(() => {}));
    await renderScreen();

    await fireEvent.press(screen.getByRole("button", { name: "로그아웃" }));
    await pressConfirmButton("로그아웃", false);

    expect(screen.getByRole("button", { name: "로그아웃" }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  describe("회원 탈퇴", () => {
    // 구독이 없으면 기본 문구만 나온다. Paddle 안내는 살아 있는 Paddle 기록이 있을 때만(웹 accountDeletionDialog와 같은 기준).
    const DELETE_MESSAGE = "할 일·설정·구글 캘린더 연동이 모두 삭제되고 복구할 수 없어요.";
    const PADDLE_NOTICE = "구독이 즉시 해지되고 남은 기간은 사라져요. 결제 14일 이내라면 환불을 요청할 수 있어요.";

    it("누르면 확인 창을 띄우고, 확인하면 탈퇴 후 로그아웃한다 — 구독이 없으면 기본 문구만", async () => {
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenCalledWith("회원 탈퇴", DELETE_MESSAGE, expect.any(Array));
      expect(mockDeleteAccount).not.toHaveBeenCalled();

      await pressConfirmButton("탈퇴하기");

      expect(mockDeleteAccount).toHaveBeenCalledTimes(1);
      // 탈퇴가 이미 기기 토큰을 지웠다 — 삭제된 uid로 푸시 해제를 다시 하지 않는다.
      expect(mockSignOut).toHaveBeenCalledWith(queryClient, { skipPushRelease: true });
    });

    it("자동 갱신 스토어 구독이 있으면 경고를 덧붙이고 구독 관리 버튼을 낸다", async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "apple", premiumUntil: future,
        sources: { apple: { status: "active", premiumUntil: future, cancelAt: null, currentPeriodEnd: future, autoRenew: true,
          startedAt: null, updatedAt: future, originalTransactionId: "1", productId: "premium_monthly", environment: "Production",
          appAccountToken: null, lastNotificationUUID: null, lastSignedDate: null } },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenCalledWith(
        "회원 탈퇴",
        `${DELETE_MESSAGE}\n\nApp Store 구독은 탈퇴해도 해지되지 않고 Apple을 통해 계속 결제돼요. 먼저 구독을 해지해 주세요.`,
        expect.any(Array),
      );
      await pressConfirmButton("구독 관리");
      expect(mockManage).toHaveBeenCalled();
      expect(mockDeleteAccount).not.toHaveBeenCalled();
    });

    it("Apple 결제 재시도(premiumUntil=지금, past_due, 자동 갱신)여도 경고를 덧붙인다", async () => {
      // 이용은 멈췄지만 App Store가 계속 청구를 시도한다 — 여기서 탈퇴하면 나중에 청구된다.
      const nowIso = new Date(Date.now()).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "free", status: "past_due", source: "apple", premiumUntil: nowIso,
        sources: { apple: { status: "past_due", premiumUntil: nowIso, cancelAt: null, currentPeriodEnd: nowIso, autoRenew: true,
          startedAt: null, updatedAt: nowIso, originalTransactionId: "1", productId: "premium_monthly", environment: "Production",
          appAccountToken: null, lastNotificationUUID: null, lastSignedDate: null } },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      // spyOn이 이전 테스트의 호출 기록을 이어받으므로 마지막 호출로 본다.
      expect(mockConfirm).toHaveBeenLastCalledWith(
        "회원 탈퇴",
        `${DELETE_MESSAGE}\n\nApp Store 구독은 탈퇴해도 해지되지 않고 Apple을 통해 계속 결제돼요. 먼저 구독을 해지해 주세요.`,
        expect.any(Array),
      );
    });

    const googleRecord = (at: string) => ({
      status: "active" as const, premiumUntil: at, cancelAt: null, currentPeriodEnd: at, autoRenew: true,
      startedAt: null, updatedAt: at, purchaseToken: "t", productId: "premium_monthly", basePlanId: "monthly",
      environment: "Production" as const, obfuscatedAccountId: null, lastMessageId: null, lastEventTime: null,
    });
    const appleRecord = (at: string) => ({
      status: "active" as const, premiumUntil: at, cancelAt: null, currentPeriodEnd: at, autoRenew: true,
      startedAt: null, updatedAt: at, originalTransactionId: "1", productId: "premium_monthly", environment: "Production" as const,
      appAccountToken: null, lastNotificationUUID: null, lastSignedDate: null,
    });
    const buttonLabels = () =>
      (mockConfirm.mock.calls.at(-1)![2]).map((button) => button.text);

    it('deletion dialog: auto-renewing google → "함께 해지돼요" notice, no "해지되지 않아요" warning', async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "google", premiumUntil: future,
        sources: { google: googleRecord(future) },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenLastCalledWith(
        "회원 탈퇴",
        `${DELETE_MESSAGE}\n\nGoogle Play 구독은 탈퇴하면 함께 해지돼요.`,
        expect.any(Array),
      );
      // 서버가 해지하므로 스토어 관리로 보낼 이유가 없다 — 구독 관리 버튼은 Apple일 때만.
      expect(buttonLabels()).toEqual(["취소", "탈퇴하기"]);
    });

    it("apple과 google이 둘 다 자동 갱신 중이면 Apple 경고와 Google 안내를 함께 보이고 구독 관리 버튼을 낸다", async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "apple", premiumUntil: future,
        sources: { apple: appleRecord(future), google: googleRecord(future) },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenLastCalledWith(
        "회원 탈퇴",
        `${DELETE_MESSAGE}\n\nApp Store 구독은 탈퇴해도 해지되지 않고 Apple을 통해 계속 결제돼요. 먼저 구독을 해지해 주세요.\n\nGoogle Play 구독은 탈퇴하면 함께 해지돼요.`,
        expect.any(Array),
      );
      expect(buttonLabels()).toEqual(["취소", "구독 관리", "탈퇴하기"]);
    });

    const paddleRecord = (status: "active" | "canceled") => ({
      status, premiumUntil: "2099-01-01T00:00:00.000Z", cancelAt: null, currentPeriodEnd: "2099-01-01T00:00:00.000Z",
      autoRenew: true, startedAt: null, updatedAt: "2026-11-01T00:00:00.000Z", subscriptionId: "sub_1", customerId: "ctm_1",
      lastWebhookEventId: null, lastEventOccurredAt: null,
    });

    it("Paddle 구독이 살아 있으면 즉시 해지·환불 안내를 덧붙인다", async () => {
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "paddle", premiumUntil: "2099-01-01T00:00:00.000Z",
        sources: { paddle: paddleRecord("active") },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenLastCalledWith("회원 탈퇴", `${DELETE_MESSAGE}\n\n${PADDLE_NOTICE}`, expect.any(Array));
    });

    it("Paddle 기록이 canceled면 Paddle 안내를 띄우지 않는다", async () => {
      mockEntitlement = { ...EMPTY_ENTITLEMENT, sources: { paddle: paddleRecord("canceled") } };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenLastCalledWith("회원 탈퇴", DELETE_MESSAGE, expect.any(Array));
    });

    it("Apple 구독만 있으면 Paddle의 '구독이 즉시 해지되고' 안내를 띄우지 않는다", async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "apple", premiumUntil: future,
        sources: { apple: appleRecord(future) },
      };
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      const message = mockConfirm.mock.calls.at(-1)![1];
      expect(message).not.toContain("구독이 즉시 해지되고");
    });

    it("Android에서는 Apple 구독이어도 구독 관리 버튼을 내지 않는다(Play 화면이 열리므로)", async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "apple", premiumUntil: future,
        sources: { apple: appleRecord(future) },
      };
      const restore = jest.replaceProperty(Platform, "OS", "android");
      try {
        await renderScreen();
        await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
        // 경고 문구는 그대로 — 다른 기기(iPhone)에서 해지해야 한다는 사실은 같다.
        expect(mockConfirm).toHaveBeenLastCalledWith(
          "회원 탈퇴",
          `${DELETE_MESSAGE}\n\nApp Store 구독은 탈퇴해도 해지되지 않고 Apple을 통해 계속 결제돼요. 먼저 구독을 해지해 주세요.`,
          expect.any(Array),
        );
        expect(buttonLabels()).toEqual(["취소", "탈퇴하기"]);
      } finally {
        restore.restore();
      }
    });

    it("iOS에서는 Apple 구독이면 구독 관리 버튼을 낸다", async () => {
      const future = new Date(Date.now() + 30 * 864e5).toISOString();
      mockEntitlement = {
        ...EMPTY_ENTITLEMENT, plan: "premium", status: "active", source: "apple", premiumUntil: future,
        sources: { apple: appleRecord(future) },
      };
      const restore = jest.replaceProperty(Platform, "OS", "ios");
      try {
        await renderScreen();
        await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
        expect(buttonLabels()).toEqual(["취소", "구독 관리", "탈퇴하기"]);
      } finally {
        restore.restore();
      }
    });

    it("취소하면 아무것도 하지 않는다", async () => {
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("취소");

      expect(mockDeleteAccount).not.toHaveBeenCalled();
    });

    it("실패하면 안내 창을 띄우고 로그아웃하지 않으며 다시 누를 수 있다", async () => {
      mockDeleteAccount.mockRejectedValueOnce(new Error("boom"));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy).toHaveBeenLastCalledWith("탈퇴 실패", "일부만 처리됐어요. 다시 시도해 주세요.");
      expect(mockReportError).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }), "auth");
      expect(mockSignOut).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "회원 탈퇴" }).props.accessibilityState).toMatchObject({ disabled: false });
    });

    it("Apple 로그인 사용자에게는 확인 창이 한 번 더 열린다고 알린다", async () => {
      mockProviderIds = ["apple.com"];
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      expect(mockConfirm).toHaveBeenLastCalledWith(
        "회원 탈퇴",
        `${DELETE_MESSAGE}\n\nApple 계정 확인 창이 한 번 더 열려요.`,
        expect.any(Array),
      );
    });

    // 안드로이드도 웹 흐름으로 Apple 해지 창이 열린다(설계 2026-12-12-android-apple-login).
    it("Android에서도 Apple 연결 계정이면 확인 창 안내를 붙인다", async () => {
      mockProviderIds = ["apple.com", "google.com"];
      const restore = jest.replaceProperty(Platform, "OS", "android");
      try {
        await renderScreen();
        await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
        expect(mockConfirm).toHaveBeenLastCalledWith(
          "회원 탈퇴",
          `${DELETE_MESSAGE}\n\nApple 계정 확인 창이 한 번 더 열려요.`,
          expect.any(Array),
        );
      } finally {
        restore.restore();
      }
    });

    it("Apple 확인 창을 닫으면 실패 안내 없이 원래 상태로 돌아간다", async () => {
      mockProviderIds = ["apple.com"];
      mockDeleteAccount.mockRejectedValueOnce(Object.assign(new Error("canceled"), { code: "ERR_REQUEST_CANCELED" }));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      const callsBefore = alertSpy.mock.calls.length;
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy.mock.calls.length).toBe(callsBefore);
      expect(mockReportError).not.toHaveBeenCalled();
      expect(mockSignOut).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "회원 탈퇴" }).props.accessibilityState).toMatchObject({ disabled: false });
    });

    it("Apple 해지 단계에서 실패하면 아무것도 지워지지 않았다고 알린다", async () => {
      mockProviderIds = ["apple.com"];
      const { AppleRevokeError } = await import("../../account/deleteAccount");
      mockDeleteAccount.mockRejectedValueOnce(new AppleRevokeError("revoke"));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy).toHaveBeenLastCalledWith("탈퇴 실패", "Apple 확인에 실패해 아무것도 삭제되지 않았어요. 다시 시도해 주세요.");
      expect(mockReportError).toHaveBeenCalledWith(expect.any(AppleRevokeError), "auth");
      expect(mockSignOut).not.toHaveBeenCalled();
    });

    it("다른 Apple ID로 확인해 멈추면 가입한 계정으로 다시 확인하라고 알리고 보고하지 않는다", async () => {
      mockProviderIds = ["apple.com"];
      mockDeleteAccount.mockRejectedValueOnce(Object.assign(new Error("mismatch"), { code: "apple/account-mismatch" }));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy).toHaveBeenLastCalledWith(
        "탈퇴 실패",
        "가입할 때 쓴 Apple 계정으로 확인해 주세요. 아무것도 삭제되지 않았어요.",
      );
      expect(mockReportError).not.toHaveBeenCalled();
      expect(mockSignOut).not.toHaveBeenCalled();
    });

    it("Android는 Apple 단계에도 진행 안내를 보여 준다(확인 창이 닫힌 뒤 해지 요청이 남아 있다)", async () => {
      let advance: (step: string) => void = () => {};
      mockDeleteAccount.mockImplementationOnce((onStep) => {
        advance = (step) => onStep?.(step);
        return new Promise(() => {});
      });
      const restore = jest.replaceProperty(Platform, "OS", "android");
      try {
        await renderScreen();
        await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
        await pressConfirmButton("탈퇴하기", false);
        await act(async () => advance("apple"));
        expect(screen.getByText("Apple 연결 해제 중…")).toBeTruthy();
      } finally {
        restore.restore();
      }
    });

    it("처리 중에는 탈퇴·로그아웃 버튼이 모두 비활성화된다", async () => {
      mockDeleteAccount.mockReturnValueOnce(new Promise(() => {}));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기", false);

      expect(screen.getByRole("button", { name: "회원 탈퇴" }).props.accessibilityState).toMatchObject({ disabled: true });
      expect(screen.getByRole("button", { name: "로그아웃" }).props.accessibilityState).toMatchObject({ disabled: true });
    });

    it("처리 중에는 지금 단계와 앱을 닫지 말라는 안내를 보여 준다", async () => {
      let advance: (step: string) => void = () => {};
      mockDeleteAccount.mockImplementationOnce((onStep) => {
        advance = (step) => onStep?.(step);
        return new Promise(() => {});
      });
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기", false);

      // Apple 단계는 네이티브 확인 창이 떠 있어 진행 창을 띄우지 않는다.
      await act(async () => advance("apple"));
      expect(screen.queryByText("완료될 때까지 앱을 닫지 마세요.")).toBeNull();

      await act(async () => advance("calendar"));
      expect(screen.getByText("구글 캘린더 연동 해제 중…")).toBeTruthy();
      expect(screen.getByText("완료될 때까지 앱을 닫지 마세요.")).toBeTruthy();

      await act(async () => advance("account"));
      expect(screen.getByText("계정과 데이터 삭제 중…")).toBeTruthy();
    });

    it("탈퇴가 실패하면 진행 안내를 닫고 실패를 알린다", async () => {
      mockDeleteAccount.mockImplementationOnce(async (onStep) => {
        onStep?.("calendar");
        throw new Error("boom");
      });
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy).toHaveBeenLastCalledWith("탈퇴 실패", "일부만 처리됐어요. 다시 시도해 주세요.");
      expect(screen.queryByText("완료될 때까지 앱을 닫지 마세요.")).toBeNull();
    });

    it("탈퇴 후 로그아웃이 실패하면 앱을 다시 실행하라고 안내한다", async () => {
      mockSignOut.mockRejectedValueOnce(new Error("signout"));
      await renderScreen();

      await fireEvent.press(screen.getByRole("button", { name: "회원 탈퇴" }));
      await pressConfirmButton("탈퇴하기");

      expect(alertSpy).toHaveBeenLastCalledWith("탈퇴 완료", "앱을 다시 실행해 주세요.");
    });
  });
});
