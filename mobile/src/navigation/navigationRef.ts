import { createNavigationContainerRef } from "@react-navigation/native";
import { addLifecycleBreadcrumb, addNavigationBreadcrumb } from "../shared/lib/sentry";

export const navigationRef = createNavigationContainerRef();

// 컨테이너가 준비되기 전(콜드 스타트로 알림을 눌러 열린 경우)에 들어온 이동은 한 건만 보류한다.
let pendingTodoId: string | null = null;

type TabState = { index: number; routes: { name: string; state?: { routes: { name: string }[] } }[] };

/**
 * 상세는 오늘 탭에서 연다. 단, 할 일 추가 시트가 떠 있으면 다른 탭으로 가도 시트가 화면을 계속 덮어
 * 상세가 보이지 않으므로, 그 시트가 있는 탭에서 시트 위에 연다(쓰던 내용도 그대로 남는다).
 */
const detailTabName = (): string => {
  const state = navigationRef.getRootState() as unknown as TabState | undefined;
  const tab = state?.routes[state.index];
  return tab?.state?.routes.some((route) => route.name === "TodoForm") ? tab.name : "오늘";
};

const openListeners = new Set<() => void>();

/** 알림을 눌러 상세로 이동하기 직전에 부른다. 해제 함수를 돌려준다. */
export const subscribeTodoDetailOpen = (listener: () => void): (() => void) => {
  openListeners.add(listener);
  return () => {
    openListeners.delete(listener);
  };
};

const navigateToTodoDetail = (todoId: string): void => {
  openListeners.forEach((listener) => listener());
  // 루트 ParamList를 따로 선언하지 않아 navigate 인자가 never로 좁혀진다. 탭 이름은 RootNavigator의 Tab.Screen과 같다.
  (navigationRef.navigate as (name: string, params: object) => void)(detailTabName(), {
    screen: "TodoDetail",
    params: { id: todoId },
  });
};

export const openTodoDetail = (todoId: string): void => {
  if (!navigationRef.isReady()) {
    pendingTodoId = todoId;
    return;
  }
  navigateToTodoDetail(todoId);
};

/** NavigationContainer onReady에서 부른다. 보류된 이동이 있으면 한 번만 실행한다. */
export const flushPendingTodoDetail = (): void => {
  if (pendingTodoId === null) return;
  const id = pendingTodoId;
  pendingTodoId = null;
  navigateToTodoDetail(id);
};

// 마지막으로 breadcrumb을 남긴 화면 이름. 같은 화면 안의 상태 변경(params 갱신 등)은 남기지 않는다.
let lastRouteName: string | undefined;

const recordRoute = (): void => {
  // 루트 ParamList를 선언하지 않아 route 타입이 never로 좁혀진다(위 navigate와 같은 이유).
  const name = (navigationRef.getCurrentRoute() as { name?: string } | undefined)?.name;
  if (!name || name === lastRouteName) return;
  addNavigationBreadcrumb(lastRouteName, name);
  lastRouteName = name;
};

/** NavigationContainer onReady. 보류된 알림 이동을 실행하고 첫 화면을 breadcrumb으로 남긴다. */
export const onNavigationReady = (): void => {
  addLifecycleBreadcrumb("nav_ready");
  recordRoute();
  flushPendingTodoDetail();
};

/** NavigationContainer onStateChange. 화면이 바뀌면 이름만(from/to) breadcrumb으로 남긴다. */
export const onNavigationStateChange = (): void => {
  recordRoute();
};
