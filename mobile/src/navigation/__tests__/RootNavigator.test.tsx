import { render, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { Platform } from "react-native";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

jest.mock("../../firebase", () => ({ db: {} }));
const mockHideSplash = jest.fn();
jest.mock("../../shared/lib/splash", () => ({ hideSplash: () => mockHideSplash() }));
jest.mock("@tododo/core", () => ({ runStartupMaintenance: jest.fn() }));
jest.mock("../../maintenance/maintenanceSchedule", () => ({
  ...(jest.requireActual("../../maintenance/maintenanceSchedule") as object),
  readLastSuccess: jest.fn(),
  writeLastSuccess: jest.fn(),
}));
jest.mock("../../premium", () => ({ useEntitlementSync: jest.fn() }));
jest.mock("../../calendarIntegration/useSyncTodosToCalendar", () => ({ useSyncTodosToCalendar: jest.fn() }));
jest.mock("../../premium/iap/resumePending", () => ({ resumePendingPurchases: jest.fn() }));
jest.mock("../../auth/useAuthState", () => ({ useAuthState: jest.fn() }));
let mockNavReady = false;
jest.mock("@react-navigation/native", () => ({
  NavigationContainer: ({ children }: { children: unknown }) => children,
  createNavigationContainerRef: () => ({ isReady: () => mockNavReady, navigate: jest.fn(), getRootState: () => undefined }),
}));
jest.mock("../../reminders", () => ({
  ReminderBannerProvider: ({ children }: { children: unknown }) => children,
  ReminderPromptProvider: ({ children }: { children: unknown }) => children,
  usePushTokenSync: jest.fn(),
  useReminderRefresh: jest.fn(),
  useForegroundReminders: jest.fn(),
  useNotificationNavigation: jest.fn(),
  useRefreshHistoryOnForeground: jest.fn(),
  cancelLegacyLocalRemindersOnce: jest.fn(() => Promise.resolve()),
}));
// 탭은 각 스택 컴포넌트를 렌더하고, 스택은 등록된 Screen(name/options)을 mockStackScreens에 모은다.
type MockScreenOptions = { title?: string; presentation?: string; headerRight?: unknown };
const mockStackScreens: { name: string; options?: MockScreenOptions | ((p: object) => MockScreenOptions) }[] = [];
const optionsOf = (s: (typeof mockStackScreens)[number]): MockScreenOptions =>
  (typeof s.options === "function" ? s.options({ navigation: { navigate: jest.fn(), getState: () => ({ routes: [] }) }, route: { key: "" } }) : s.options) ?? {};
const mockNavigatorOptions: unknown[] = [];
jest.mock("@react-navigation/bottom-tabs", () => ({
  createBottomTabNavigator: () => ({
    Navigator: ({ children }: { children: unknown }) => children,
    Screen: ({ component: C }: { component: () => null }) => <C />,
  }),
}));
jest.mock("@react-navigation/native-stack", () => ({
  createNativeStackNavigator: () => ({
    Navigator: ({ children, screenOptions }: { children: unknown; screenOptions?: unknown }) => {
      mockNavigatorOptions.push(screenOptions);
      return children;
    },
    Screen: (props: (typeof mockStackScreens)[number]) => {
      mockStackScreens.push(props);
      return null;
    },
  }),
}));
jest.mock("lucide-react-native", () => ({ Sun: () => null, ListTodo: () => null, CalendarDays: () => null, UserRound: () => null, ChartColumn: () => null }));
let mockLoginConfirm: ConfirmContextValue | undefined;
jest.mock("../../screens/LoginScreen", () => ({
  LoginScreen: () => {
    const { useConfirm } = jest.requireActual<typeof import("../../shared/ui/confirm/ConfirmProvider")>(
      "../../shared/ui/confirm/ConfirmProvider",
    );
    mockLoginConfirm = useConfirm();
    return null;
  },
}));
jest.mock("../../screens/TodayScreen", () => ({ TodayScreen: () => null }));
jest.mock("../../screens/TodoListScreen", () => ({ TodoListScreen: () => null }));
jest.mock("../../screens/TodoFormScreen", () => ({ TodoFormScreen: () => null }));
jest.mock("../../screens/TodoDetailScreen", () => ({ TodoDetailScreen: () => null }));
jest.mock("../../screens/CalendarScreen", () => ({ CalendarScreen: () => null }));
jest.mock("../../screens/AccountScreen", () => ({ AccountScreen: () => null }));
jest.mock("../../screens/NotificationsScreen", () => ({ NotificationsScreen: () => null }));
jest.mock("../../screens/AiPlanScreen", () => ({ AiPlanScreen: () => null }));
jest.mock("../../screens/InsightsScreen", () => ({ InsightsScreen: () => null }));
jest.mock("../../shared/ui/iconButton/IconButton", () => ({ IconButton: () => null }));

import { runStartupMaintenance } from "@tododo/core";
import { readLastSuccess } from "../../maintenance/maintenanceSchedule";
import { useAuthState } from "../../auth/useAuthState";
import { resetStartupMaintenanceState } from "../../maintenance/useStartupMaintenance";
import { resumePendingPurchases } from "../../premium/iap/resumePending";
import { RootNavigator } from "../RootNavigator";
import { openTodoDetail } from "../navigationRef";

const runMock = runStartupMaintenance as unknown as jest.Mock<(...a: unknown[]) => Promise<unknown>>;
const authMock = useAuthState as unknown as jest.Mock<() => { user: { uid: string } | null; loading: boolean }>;
const resumeMock = resumePendingPurchases as unknown as jest.Mock<() => Promise<void>>;
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe("RootNavigator 정리 작업", () => {
  beforeEach(() => {
    resetStartupMaintenanceState();
    runMock.mockReset().mockResolvedValue({ written: 0, failedSweeps: [] });
    (readLastSuccess as unknown as jest.Mock<() => Promise<null>>).mockResolvedValue(null);
  });

  it("로그인 -> 로그아웃 -> 같은 계정 재로그인하면 다시 실행한다", async () => {
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <RootNavigator />
      </QueryClientProvider>
    );
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    const r = await render(ui());
    await flush();
    expect(runMock).toHaveBeenCalledTimes(1);

    authMock.mockReturnValue({ user: null, loading: false });
    await r.rerender(ui());
    await flush();
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await r.rerender(ui());
    await flush();
    expect(runMock).toHaveBeenCalledTimes(2);
  });
});

describe("RootNavigator 확인 창", () => {
  it("로그인 화면이 사라진 뒤에 띄운 안내도 보인다", async () => {
    runMock.mockReset().mockResolvedValue({ written: 0, failedSweeps: [] });
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <RootNavigator />
      </QueryClientProvider>
    );
    authMock.mockReturnValue({ user: null, loading: false });
    const r = await render(ui());
    await flush();

    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await r.rerender(ui());
    await flush();
    await act(async () => mockLoginConfirm?.show("로그인 방법 연결", "안내"));
    expect(r.getByText("로그인 방법 연결")).toBeTruthy();
  });
});

describe("RootNavigator 알림으로 이동", () => {
  it("떠 있던 선택 창을 취소로 닫는다", async () => {
    runMock.mockReset().mockResolvedValue({ written: 0, failedSweeps: [] });
    mockNavReady = true;
    try {
      authMock.mockReturnValue({ user: null, loading: false });
      const r = await render(
        <QueryClientProvider client={new QueryClient()}>
          <RootNavigator />
        </QueryClientProvider>,
      );
      await flush();
      const remove = jest.fn();
      await act(async () =>
        mockLoginConfirm?.show("할 일 삭제", "삭제할까요?", [
          { text: "취소", style: "cancel" },
          { text: "삭제", style: "destructive", onPress: remove },
        ]),
      );
      expect(r.getByText("삭제할까요?")).toBeTruthy();
      await act(async () => openTodoDetail("t1"));
      expect(r.queryByText("삭제할까요?")).toBeNull();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      mockNavReady = false;
    }
  });
});

describe("RootNavigator 미처리 거래 재검증", () => {
  beforeEach(() => {
    resetStartupMaintenanceState();
    runMock.mockReset().mockResolvedValue({ written: 0, failedSweeps: [] });
    (readLastSuccess as unknown as jest.Mock<() => Promise<null>>).mockResolvedValue(null);
    resumeMock.mockReset().mockResolvedValue(undefined);
  });

  it("로그인 상태에서만 1회 부르고, 다시 렌더해도 또 부르지 않는다", async () => {
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <RootNavigator />
      </QueryClientProvider>
    );
    authMock.mockReturnValue({ user: null, loading: false });
    const r = await render(ui());
    await flush();
    expect(resumeMock).not.toHaveBeenCalled();

    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await r.rerender(ui());
    await flush();
    await r.rerender(ui());
    await flush();
    expect(resumeMock).toHaveBeenCalledTimes(1);
  });
});

describe("RootNavigator 라우트", () => {
  it("목록 스택에만 AiPlan 화면이 있고 제목은 「AI로 계획」", async () => {
    mockStackScreens.length = 0;
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    const aiPlan = mockStackScreens.filter((s) => s.name === "AiPlan");
    expect(aiPlan).toHaveLength(1);
    expect(optionsOf(aiPlan[0]).title).toBe("AI로 계획");
  });

  it("로그인하면 통계 스택에 Insights·Account가 등록된다", async () => {
    mockStackScreens.length = 0;
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    const insights = mockStackScreens.filter((s) => s.name === "Insights");
    expect(insights).toHaveLength(1);
    expect(optionsOf(insights[0]).title).toBe("통계");
    expect(mockStackScreens.filter((s) => s.name === "Account")).toHaveLength(4);
    expect(mockStackScreens.filter((s) => s.name === "Notifications")).toHaveLength(4);
  });

  it("할 일 추가는 세 스택 모두 시트로 열고, 벨·계정 아이콘은 네 탭의 첫 화면에만 둔다", async () => {
    mockStackScreens.length = 0;
    mockNavigatorOptions.length = 0;
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    const forms = mockStackScreens.filter((s) => s.name === "TodoForm");
    expect(forms.map((s) => optionsOf(s).presentation)).toEqual(["pageSheet", "pageSheet", "pageSheet"]);
    expect(mockNavigatorOptions.every((o) => o === undefined)).toBe(true);
    const withActions = mockStackScreens.filter((s) => optionsOf(s).headerRight).map((s) => s.name);
    expect(withActions).toEqual(["Today", "TodoList", "Calendar", "Insights"]);
  });

  it("할 일 추가 시트 위에 열린 상세에만 닫기 버튼을 둔다", async () => {
    mockStackScreens.length = 0;
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    const details = mockStackScreens.filter((s) => s.name === "TodoDetail");
    expect(details).toHaveLength(3);
    const headerLeft = (screen: (typeof mockStackScreens)[number], names: string[], key: string) => {
      const routes = names.map((name) => ({ name, key: name }));
      const navigation = { getState: () => ({ routes }), goBack: jest.fn() };
      return (screen.options as (p: object) => { headerLeft?: unknown })({ navigation, route: { key } }).headerLeft;
    };
    for (const d of details) {
      expect(headerLeft(d, ["Today", "TodoForm", "TodoDetail"], "TodoDetail")).toBeDefined();
      expect(headerLeft(d, ["Today", "TodoDetail"], "TodoDetail")).toBeUndefined();
      // 상세에서 하위 할 일을 추가하는 중이면 상세는 시트 아래에 있다.
      expect(headerLeft(d, ["Today", "TodoDetail", "TodoForm"], "TodoDetail")).toBeUndefined();
    }
  });

  it("인증 상태를 확인하는 동안은 스플래시를 유지하고, 정해지면 숨긴다", async () => {
    mockHideSplash.mockClear();
    authMock.mockReturnValue({ user: null, loading: true });
    const view = await render(<QueryClientProvider client={new QueryClient()}><RootNavigator /></QueryClientProvider>);
    await flush();
    expect(mockHideSplash).not.toHaveBeenCalled();
    authMock.mockReturnValue({ user: null, loading: false });
    await view.rerender(<QueryClientProvider client={new QueryClient()}><RootNavigator /></QueryClientProvider>);
    await flush();
    expect(mockHideSplash).toHaveBeenCalled();
  });
});


describe("RootNavigator 옛 로컬 알림 취소", () => {
  it("로그아웃 상태에서도 앱 시작 시 옛 로컬 알림 취소를 부른다", async () => {
    const { cancelLegacyLocalRemindersOnce } = jest.requireMock("../../reminders") as {
      cancelLegacyLocalRemindersOnce: jest.Mock<() => Promise<void>>;
    };
    cancelLegacyLocalRemindersOnce.mockClear();
    authMock.mockReturnValue({ user: null, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    await flush();
    expect(cancelLegacyLocalRemindersOnce).toHaveBeenCalledTimes(1);
  });

  it("취소가 실패하면 reminder로 보고한다", async () => {
    const { cancelLegacyLocalRemindersOnce } = jest.requireMock("../../reminders") as {
      cancelLegacyLocalRemindersOnce: jest.Mock<() => Promise<void>>;
    };
    const sentryMock = jest.requireMock("@sentry/react-native") as { captureException: jest.Mock };
    sentryMock.captureException.mockClear();
    cancelLegacyLocalRemindersOnce.mockReset().mockRejectedValueOnce(new Error("native"));
    authMock.mockReturnValue({ user: null, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    await flush();
    expect(sentryMock.captureException).toHaveBeenCalledWith(expect.any(Error), { tags: { feature: "reminder" } });
    cancelLegacyLocalRemindersOnce.mockImplementation(() => Promise.resolve());
  });
});

describe("RootNavigator 푸시 알림 플랫폼", () => {
  type Hooks = Record<
    "usePushTokenSync" | "useForegroundReminders" | "useNotificationNavigation" | "useReminderRefresh" | "useRefreshHistoryOnForeground",
    jest.Mock
  >;
  const renderSignedIn = async () => {
    const hooks = jest.requireMock("../../reminders") as Hooks;
    Object.values(hooks).forEach((h) => typeof h?.mockClear === "function" && h.mockClear());
    authMock.mockReturnValue({ user: { uid: "u1" }, loading: false });
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <RootNavigator />
      </QueryClientProvider>,
    );
    await flush();
    return hooks;
  };

  it("iOS에서는 토큰 동기화·포그라운드 수신·알림 탭 이동을 켠다", async () => {
    const hooks = await renderSignedIn();
    expect(hooks.usePushTokenSync).toHaveBeenCalled();
    expect(hooks.useForegroundReminders).toHaveBeenCalled();
    expect(hooks.useNotificationNavigation).toHaveBeenCalled();
  });

  it("Android에서도 기기 푸시 훅(토큰 동기화·포그라운드 수신·알림 탭 이동)을 켠다", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "android");
    try {
      const hooks = await renderSignedIn();
      expect(hooks.usePushTokenSync).toHaveBeenCalled();
      expect(hooks.useForegroundReminders).toHaveBeenCalled();
      expect(hooks.useNotificationNavigation).toHaveBeenCalled();
      // 다른 기기(웹·iPhone)의 예약은 이 기기의 할 일 변경으로도 갱신돼야 한다.
      expect(hooks.useReminderRefresh).toHaveBeenCalled();
      expect(hooks.useRefreshHistoryOnForeground).toHaveBeenCalled();
    } finally {
      restore.restore();
    }
  });
});
