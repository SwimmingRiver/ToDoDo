import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { navigationRef, onNavigationReady, onNavigationStateChange, openTodoDetail } from "../navigationRef";

const sentry = jest.requireMock("@sentry/react-native") as { addBreadcrumb: jest.Mock };
const crumbs = () => sentry.addBreadcrumb.mock.calls.map((c) => c[0] as { category: string; data: Record<string, unknown> });

let currentRoute: { name: string; key: string; params?: object } | undefined;

describe("화면 이동 breadcrumb", () => {
  beforeEach(() => {
    sentry.addBreadcrumb.mockClear();
    jest.spyOn(navigationRef, "getCurrentRoute").mockImplementation((() => currentRoute) as never);
    jest.spyOn(navigationRef, "isReady").mockReturnValue(true);
  });

  it("준비되면 nav_ready와 첫 화면을, 이후 화면이 바뀔 때마다 from/to를 남긴다(params는 남기지 않는다)", () => {
    currentRoute = { name: "오늘", key: "k1" };
    onNavigationReady();
    currentRoute = { name: "TodoDetail", key: "k2", params: { id: "todo-secret-id" } };
    onNavigationStateChange();

    expect(crumbs()).toEqual([
      { category: "app.lifecycle", type: "info", level: "info", data: { stage: "nav_ready" } },
      { category: "navigation", type: "navigation", data: { from: undefined, to: "오늘" } },
      { category: "navigation", type: "navigation", data: { from: "오늘", to: "TodoDetail" } },
    ]);
    expect(JSON.stringify(crumbs())).not.toContain("todo-secret-id");
  });

  it("같은 화면에 머무는 상태 변경(파라미터 갱신 등)은 남기지 않는다", () => {
    currentRoute = { name: "목록", key: "k3" };
    onNavigationStateChange();
    sentry.addBreadcrumb.mockClear();
    onNavigationStateChange();
    expect(crumbs()).toEqual([]);
  });
});

describe("알림으로 할 일 상세 열기", () => {
  const navigate = jest.fn();
  const openWith = (focusedTab: string, stackRoutes?: string[]) => {
    const tabs = ["오늘", "목록", "캘린더", "통계"];
    jest.spyOn(navigationRef, "isReady").mockReturnValue(true);
    jest.spyOn(navigationRef, "getRootState").mockReturnValue({
      index: tabs.indexOf(focusedTab),
      routes: tabs.map((name) => ({
        name,
        key: name,
        state: name === focusedTab && stackRoutes ? { routes: stackRoutes.map((r) => ({ name: r })) } : undefined,
      })),
    } as never);
    jest.spyOn(navigationRef, "navigate").mockImplementation(navigate as never);
    navigate.mockClear();
    openTodoDetail("t1");
    return navigate.mock.calls[0];
  };
  const detail = { screen: "TodoDetail", params: { id: "t1" } };

  it("보통은 오늘 탭에서 연다", () => {
    expect(openWith("목록", ["TodoList"])).toEqual(["오늘", detail]);
    expect(openWith("통계")).toEqual(["오늘", detail]);
  });

  it("할 일 추가 시트가 떠 있으면 시트에 가리지 않게 같은 탭에서 연다", () => {
    expect(openWith("목록", ["TodoList", "TodoForm"])).toEqual(["목록", detail]);
    expect(openWith("캘린더", ["Calendar", "TodoDetail", "TodoForm"])).toEqual(["캘린더", detail]);
  });
});
