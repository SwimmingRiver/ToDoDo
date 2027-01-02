import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { Sun, ListTodo, CalendarDays, ChartColumn } from "lucide-react-native";
import { useAuthState } from "../auth/useAuthState";
import { LoginScreen } from "../screens/LoginScreen";
import { TodayScreen } from "../screens/TodayScreen";
import { TodoListScreen } from "../screens/TodoListScreen";
import { TodoFormScreen } from "../screens/TodoFormScreen";
import { TodoDetailScreen } from "../screens/TodoDetailScreen";
import { CalendarScreen } from "../screens/CalendarScreen";
import { InsightsScreen } from "../screens/InsightsScreen";
import { AccountScreen } from "../screens/AccountScreen";
import { AiPlanScreen } from "../screens/AiPlanScreen";
import { HeaderActions } from "./HeaderActions";
import { NotificationsScreen } from "../screens/NotificationsScreen";
import type { TodayStackParamList, TodoListStackParamList, CalendarStackParamList, InsightsStackParamList } from "./types";
import { Button } from "../shared/ui/button/Button";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { FIXED_SLOT_MAX_FONT_SCALE } from "../theme/fontScale";
import { useEntitlementSync } from "../premium";
import { useStartupMaintenance } from "../maintenance/useStartupMaintenance";
import { resumePendingPurchases } from "../premium/iap/resumePending";
import { useSyncTodosToCalendar } from "../calendarIntegration/useSyncTodosToCalendar";
import { ConfirmProvider, useConfirm } from "../shared/ui/confirm/ConfirmProvider";
import { ToastProvider } from "../shared/ui/toast/ToastProvider";
import { hideSplash } from "../shared/lib/splash";
import { reportError } from "../shared/lib/sentry";
import {
  ReminderBannerProvider,
  ReminderPromptProvider,
  cancelLegacyLocalRemindersOnce,
  useForegroundReminders,
  useNotificationNavigation,
  usePushTokenSync,
  useRefreshHistoryOnForeground,
  useReminderRefresh,
} from "../reminders";
import { navigationRef, onNavigationReady, onNavigationStateChange, subscribeTodoDetailOpen } from "./navigationRef";

const TodayStack = createNativeStackNavigator<TodayStackParamList>();
const TodoListStack = createNativeStackNavigator<TodoListStackParamList>();
const CalendarStack = createNativeStackNavigator<CalendarStackParamList>();
const InsightsStack = createNativeStackNavigator<InsightsStackParamList>();
const Tab = createBottomTabNavigator();

// 벨·계정 아이콘은 네 탭의 첫 화면에만 둔다. navigation 타입을 스택별 ParamList가
// 아니라 navigate만 요구하는 모양으로 좁혀야 네 스택에 같은 함수를 넘길 수 있다.
type HeaderNavigation = { navigate: (name: "Notifications" | "Account") => void };

const rootScreenOptions =
  (title: string) =>
  ({ navigation }: { navigation: HeaderNavigation }): NativeStackNavigationOptions => ({
    title,
    headerRight: () => <HeaderActions navigate={navigation.navigate} />,
  });

// 잠깐 적고 돌아오는 화면이라 시트로 연다(Android는 전체 화면 모달). 취소·추가 버튼은 TodoFormScreen이 채운다.
const todoFormScreenOptions: NativeStackNavigationOptions = { title: "할 일 추가", presentation: "pageSheet" };

// 추가 시트가 열린 채 알림으로 상세에 들어오면 상세도 시트로 겹쳐 뜬다. 이때는 뒤로가기 버튼이 없어 닫기를 둔다.
type DetailNavigation = { getState: () => { routes: { key: string; name: string }[] }; goBack: () => void };

const todoDetailScreenOptions = ({
  navigation,
  route,
}: {
  navigation: DetailNavigation;
  route: { key: string };
}): NativeStackNavigationOptions => {
  const { routes } = navigation.getState();
  const below = routes.slice(0, routes.findIndex((r) => r.key === route.key));
  if (!below.some((r) => r.name === "TodoForm")) return { title: "할 일 상세" };
  return {
    title: "할 일 상세",
    headerLeft: () => (
      <Button
        title="닫기"
        variant="text"
        onPress={navigation.goBack}
        style={{ paddingHorizontal: spacing.sm }}
        maxFontSizeMultiplier={FIXED_SLOT_MAX_FONT_SCALE}
      />
    ),
  };
};

const TodayTabStack = () => (
  <TodayStack.Navigator>
    <TodayStack.Screen name="Today" component={TodayScreen} options={rootScreenOptions("오늘")} />
    <TodayStack.Screen name="TodoForm" component={TodoFormScreen} options={todoFormScreenOptions} />
    <TodayStack.Screen name="TodoDetail" component={TodoDetailScreen} options={todoDetailScreenOptions} />
    <TodayStack.Screen name="Account" component={AccountScreen} options={{ title: "계정" }} />
    <TodayStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "알림" }} />
  </TodayStack.Navigator>
);

const TodoListTabStack = () => (
  <TodoListStack.Navigator>
    <TodoListStack.Screen name="TodoList" component={TodoListScreen} options={rootScreenOptions("목록")} />
    <TodoListStack.Screen name="TodoForm" component={TodoFormScreen} options={todoFormScreenOptions} />
    <TodoListStack.Screen name="TodoDetail" component={TodoDetailScreen} options={todoDetailScreenOptions} />
    <TodoListStack.Screen name="AiPlan" component={AiPlanScreen} options={{ title: "AI로 계획" }} />
    <TodoListStack.Screen name="Account" component={AccountScreen} options={{ title: "계정" }} />
    <TodoListStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "알림" }} />
  </TodoListStack.Navigator>
);

const CalendarTabStack = () => (
  <CalendarStack.Navigator>
    <CalendarStack.Screen name="Calendar" component={CalendarScreen} options={rootScreenOptions("캘린더")} />
    <CalendarStack.Screen name="TodoForm" component={TodoFormScreen} options={todoFormScreenOptions} />
    <CalendarStack.Screen name="TodoDetail" component={TodoDetailScreen} options={todoDetailScreenOptions} />
    <CalendarStack.Screen name="Account" component={AccountScreen} options={{ title: "계정" }} />
    <CalendarStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "알림" }} />
  </CalendarStack.Navigator>
);

const InsightsTabStack = () => (
  <InsightsStack.Navigator>
    <InsightsStack.Screen name="Insights" component={InsightsScreen} options={rootScreenOptions("통계")} />
    <InsightsStack.Screen name="Account" component={AccountScreen} options={{ title: "계정" }} />
    <InsightsStack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "알림" }} />
  </InsightsStack.Navigator>
);

const MainTabs = () => {
  return (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.brand.strong,
      tabBarInactiveTintColor: colors.text.tertiary,
    }}
  >
    <Tab.Screen
      name="오늘"
      component={TodayTabStack}
      options={{ tabBarIcon: ({ color, size }) => <Sun color={color} size={size} /> }}
    />
    <Tab.Screen
      name="목록"
      component={TodoListTabStack}
      options={{ tabBarIcon: ({ color, size }) => <ListTodo color={color} size={size} /> }}
    />
    <Tab.Screen
      name="캘린더"
      component={CalendarTabStack}
      options={{ tabBarIcon: ({ color, size }) => <CalendarDays color={color} size={size} /> }}
    />
    <Tab.Screen
      name="통계"
      component={InsightsTabStack}
      options={{ tabBarIcon: ({ color, size }) => <ChartColumn color={color} size={size} /> }}
    />
  </Tab.Navigator>
  );
};

// 로그인 상태에서만 구독해야 해서, 조건부 렌더 가능한 컴포넌트로 감싼다.
const EntitlementSync = () => {
  useEntitlementSync();
  return null;
};

// 할 일 → 구글 캘린더 단방향 동기화. 로그인 중에만 돌아야 해서 EntitlementSync와 같이 감싼다.
// 무료 사용자는 연동 상태 조회 자체가 꺼져 있어 아무 요청도 하지 않는다.
const CalendarSync = () => {
  useSyncTodosToCalendar();
  return null;
};

// 서버 푸시 알림: 예약 갱신 신호·기록 갱신은 이 기기의 알림 권한과 무관하다(다른 기기에서 켰을 수 있다).
// 로그인 중에만 돈다.
const ReminderSync = () => {
  useReminderRefresh();
  useRefreshHistoryOnForeground();
  return null;
};

// 이 기기의 푸시: 토큰 동기화, 포그라운드 배너, 알림 탭 이동. iOS·안드로이드 공통(안드로이드 권한은 pushClient가
// expo-notifications로 다룬다, 설계 2026-12-13-android-push).
const DevicePushSync = () => {
  usePushTokenSync();
  useForegroundReminders();
  useNotificationNavigation();
  return null;
};

// 지난 실행에서 끝내지 못한 스토어 거래(검증 실패·앱 종료)를 로그인 직후 한 번 다시 검증한다.
// 서버 검증에 ID 토큰이 필요해 로그인 분기 안에서 마운트한다. resumePendingPurchases는 던지지 않는다.
const PendingPurchaseResume = () => {
  useEffect(() => {
    void resumePendingPurchases();
  }, []);
  return null;
};

// 확인 창이 떠 있어도 알림은 누를 수 있다. 창을 그대로 두면 앞 화면의 "삭제할까요?"가 다른 할 일 위에 남거나,
// 새로 열린 시트 뒤에 가려져 다음 확인 창까지 막는다. 질문을 떠난 것으로 보고 취소한다.
const CancelConfirmOnNotificationOpen = () => {
  const { cancelChoices } = useConfirm();
  useEffect(() => subscribeTodoDetailOpen(cancelChoices), [cancelChoices]);
  return null;
};

export const RootNavigator = () => {
  const { user, loading } = useAuthState();
  // MainTabs는 로그인 중에만 마운트되므로, 로그아웃(uid -> null)을 보려면 항상 마운트된 여기서 호출해야 한다.
  useStartupMaintenance(user?.uid ?? null);

  // 푸시로 옮기기 전 예약해 둔 로컬 알림이 푸시와 겹쳐 울리지 않도록 앱 시작 시 한 번 취소한다.
  // 로그인 여부와 무관하다(로그아웃 상태에서도 옛 예약은 울린다) — 그래서 항상 마운트된 여기서 부른다.
  useEffect(() => {
    cancelLegacyLocalRemindersOnce().catch((error) => reportError(error, "reminder"));
  }, []);

  // 로그인 상태가 정해지면(로그인 화면 또는 탭) 네이티브 스플래시를 걷는다.
  useEffect(() => {
    if (!loading) hideSplash();
  }, [loading]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer ref={navigationRef} onReady={onNavigationReady} onStateChange={onNavigationStateChange}>
      <ConfirmProvider uid={user?.uid ?? null}>
        <CancelConfirmOnNotificationOpen />
        {user ? (
          <ToastProvider>
            <ReminderBannerProvider>
              {/* 할 일 저장 직후의 알림 권한 안내. 폼 화면은 저장하자마자 닫히므로 화면 밖에 둔다. */}
              <ReminderPromptProvider>
                <EntitlementSync />
                <CalendarSync />
                <ReminderSync />
                <DevicePushSync />
                <PendingPurchaseResume />
                <MainTabs />
              </ReminderPromptProvider>
            </ReminderBannerProvider>
          </ToastProvider>
        ) : (
          <LoginScreen />
        )}
      </ConfirmProvider>
    </NavigationContainer>
  );
};
