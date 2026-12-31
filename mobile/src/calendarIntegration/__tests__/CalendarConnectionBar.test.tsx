import { act, render, screen, fireEvent, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { Todo } from "@tododo/core";
import { DisconnectPartialError, type SyncSnapshot } from "@tododo/core/dist/calendarSync/index.js";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

const mockConfirm = jest.fn<ConfirmContextValue["show"]>();
jest.mock("../../shared/ui/confirm/ConfirmProvider", () => ({
  useConfirm: () => ({ show: (...args: Parameters<ConfirmContextValue["show"]>) => mockConfirm(...args) }),
}));

const mockReportError = jest.fn();
jest.mock("../../shared/lib/sentry", () => ({ reportError: (...args: unknown[]) => mockReportError(...args) }));

const mockShowToast = jest.fn();
jest.mock("../../shared/ui/toast/ToastProvider", () => ({ useToast: () => ({ show: mockShowToast }) }));

let mockPremium = { isPremium: true, isLoading: false };
jest.mock("../../premium", () => ({ useIsPremium: () => mockPremium }));
jest.mock("../../auth/useAuthState", () => ({
  useAuthState: () => ({ user: { uid: "uid-1" }, loading: false }),
}));
const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));

let mockStatus: { data: { connected: boolean; status: "active" | "revoked" } | undefined; isLoading: boolean };
const mockConnect = jest.fn<() => Promise<string>>();
const mockDisconnect = jest.fn<
  (todos: unknown[], orphans?: string[], onProgress?: (done: number) => void) => Promise<{ allDeleted: boolean }>
>();
jest.mock("../useCalendarIntegration", () => ({
  useCalendarIntegrationStatus: () => mockStatus,
  useConnectCalendar: () => ({ connect: mockConnect }),
  useDisconnectCalendar: () => ({ disconnect: mockDisconnect }),
}));
jest.mock("../snapshotStorage", () => {
  const core = jest.requireActual("@tododo/core/dist/calendarSync/index.js") as Record<string, unknown>;
  return { loadSnapshot: jest.fn(), findOrphanGoogleEventIds: core.findOrphanGoogleEventIds };
});

import { loadSnapshot } from "../snapshotStorage";
import { CalendarConnectionBar } from "../components/CalendarConnectionBar";

const mockLoadSnapshot = jest.mocked(loadSnapshot);

const makeTodo = (overrides: Partial<Todo>): Todo => ({
  id: "id",
  userId: "uid-1",
  title: "title",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPremium = { isPremium: true, isLoading: false };
  mockStatus = { data: { connected: false, status: "active" }, isLoading: false };
  mockLoadSnapshot.mockResolvedValue(new Map() as SyncSnapshot);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

describe("CalendarConnectionBar 상태별 렌더", () => {
  it("무료면 잠금 안내와 '구독 알아보기'를 보여주고, 누르면 Account로 이동한다", async () => {
    mockPremium = { isPremium: false, isLoading: false };
    await render(<CalendarConnectionBar todos={[]} />);
    expect(screen.getByText("구글 캘린더 연동 (프리미엄)")).toBeTruthy();
    expect(screen.getByText("할 일을 구글 캘린더로 보내려면 프리미엄 구독이 필요해요")).toBeTruthy();
    expect(screen.queryByText("구글 캘린더 연동")).toBeNull();
    await fireEvent.press(screen.getByText("구독 알아보기"));
    expect(mockNavigate).toHaveBeenCalledWith("Account");
  });

  it("엔타이틀먼트 로딩 중이면 버튼·안내 없이 빈 자리만 둔다", async () => {
    mockPremium = { isPremium: false, isLoading: true };
    await render(<CalendarConnectionBar todos={[]} />);
    expect(screen.getByTestId("calendar-connection-placeholder")).toBeTruthy();
    expect(screen.queryByText("구독 알아보기")).toBeNull();
    expect(screen.queryByText("구글 캘린더 연동")).toBeNull();
  });

  it("미연동이면 '구글 캘린더 연동' 버튼", async () => {
    await render(<CalendarConnectionBar todos={[]} />);
    expect(screen.getByText("구글 캘린더 연동")).toBeTruthy();
    expect(screen.queryByText("연동 해제")).toBeNull();
  });

  it("연동이면 '연동 해제' 버튼", async () => {
    mockStatus = { data: { connected: true, status: "active" }, isLoading: false };
    await render(<CalendarConnectionBar todos={[]} />);
    expect(screen.getByText("연동 해제")).toBeTruthy();
    expect(screen.queryByText("연동이 끊겼어요. 다시 연결해주세요")).toBeNull();
  });

  it("revoked면 안내 문구와 '연동 해제' 버튼", async () => {
    mockStatus = { data: { connected: true, status: "revoked" }, isLoading: false };
    await render(<CalendarConnectionBar todos={[]} />);
    expect(screen.getByText("연동이 끊겼어요. 다시 연결해주세요")).toBeTruthy();
    expect(screen.getByText("연동 해제")).toBeTruthy();
  });
});

describe("CalendarConnectionBar 연결", () => {
  it.each([
    ["connected", ["연동 완료", "할 일이 구글 캘린더에도 보여요. 알림은 ToDoDo 알림 설정대로 받아요"]],
    ["error", ["구글 캘린더를 연동하지 못했어요", "다시 시도해주세요"]],
    ["saveFailed", ["연동 상태 저장 실패", "구글 캘린더를 다시 연결해주세요"]],
  ])("결과가 %s면 해당 토스트를 띄운다", async (result, args) => {
    mockConnect.mockResolvedValue(result);
    await render(<CalendarConnectionBar todos={[]} />);
    await fireEvent.press(screen.getByText("구글 캘린더 연동"));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(...args));
  });

  it("cancelled면 아무 안내도 띄우지 않는다", async () => {
    mockConnect.mockResolvedValue("cancelled");
    await render(<CalendarConnectionBar todos={[]} />);
    await fireEvent.press(screen.getByText("구글 캘린더 연동"));
    expect(mockConnect).toHaveBeenCalled();
    // 처리가 끝나 버튼이 다시 활성화된 뒤에도 안내가 없어야 한다.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "구글 캘린더 연동" }).props.accessibilityState).toEqual({
        disabled: false,
      }),
    );
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it("진행 중에 두 번 눌러도 connect는 한 번만 부른다", async () => {
    let resolve!: (v: string) => void;
    mockConnect.mockImplementation(() => new Promise((r) => (resolve = r)));
    await render(<CalendarConnectionBar todos={[]} />);
    const button = screen.getByText("구글 캘린더 연동");
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    resolve("cancelled");
    // 진행이 끝나면 버튼이 다시 활성화된다 — 상태 정리까지 기다려 다음 테스트로 새지 않게 한다.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "구글 캘린더 연동" }).props.accessibilityState).toEqual({
        disabled: false,
      }),
    );
  });
});

describe("CalendarConnectionBar 해제", () => {
  beforeEach(() => {
    mockStatus = { data: { connected: true, status: "active" }, isLoading: false };
  });

  const pressConfirmButton = async (text: string) => {
    const buttons = mockConfirm.mock.calls.at(-1)?.[2];
    await act(async () => buttons?.find((b) => b.text === text)?.onPress?.());
  };
  const confirmDisconnect = async () => {
    await fireEvent.press(screen.getByText("연동 해제"));
    await pressConfirmButton("연동 해제");
  };
  const makeSynced = (count: number) =>
    Array.from({ length: count }, (_, i) => makeTodo({ id: `t${i}`, googleEventId: `ev-${i}` }));

  it("먼저 확인 창을 띄우고, 취소하면 해제하지 않는다", async () => {
    await render(<CalendarConnectionBar todos={makeSynced(1)} />);
    await fireEvent.press(screen.getByText("연동 해제"));
    expect(mockConfirm).toHaveBeenCalledWith(
      "구글 캘린더 연동을 해제할까요?",
      "ToDoDo가 구글 캘린더에 추가한 일정이 지워져요. ToDoDo의 할 일은 그대로 있어요.",
      expect.anything(),
    );
    await pressConfirmButton("취소");
    expect(mockDisconnect).not.toHaveBeenCalled();
    expect(screen.queryByText("구글 캘린더 연동 해제 중…")).toBeNull();
  });

  it("해제하는 동안 진행 창에 개수를 보여 주고, 끝나면 닫는다", async () => {
    let finish: (r: { allDeleted: boolean }) => void = () => {};
    mockDisconnect.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await render(<CalendarConnectionBar todos={makeSynced(23)} />);
    await confirmDisconnect();
    expect(screen.getByText("구글 캘린더 연동 해제 중…")).toBeTruthy();
    expect(screen.getByText("완료될 때까지 앱을 닫거나\n다른 앱으로 이동하지 마세요.")).toBeTruthy();
    expect(screen.getByText("일정 23개 중 0개 정리")).toBeTruthy();
    await act(async () => mockDisconnect.mock.calls[0][2]?.(10));
    expect(screen.getByText("일정 23개 중 10개 정리")).toBeTruthy();
    await act(async () => finish({ allDeleted: true }));
    expect(screen.queryByText("구글 캘린더 연동 해제 중…")).toBeNull();
  });

  it("일정이 10개 이하면 개수 없이 안내만 보여 준다", async () => {
    mockDisconnect.mockReturnValue(new Promise(() => {}));
    await render(<CalendarConnectionBar todos={makeSynced(10)} />);
    await confirmDisconnect();
    expect(screen.getByText("구글 캘린더 연동 해제 중…")).toBeTruthy();
    expect(screen.queryByText(/개 정리/)).toBeNull();
  });

  it("googleEventId가 있는 할 일과 스냅샷 고아 id를 함께 넘기고, 전부 지워지면 완료 토스트", async () => {
    mockLoadSnapshot.mockResolvedValue(
      new Map([
        ["a", { googleEventId: "ev-a" }],
        ["gone", { googleEventId: "ev-gone" }],
      ]) as unknown as SyncSnapshot,
    );
    mockDisconnect.mockResolvedValue({ allDeleted: true });
    const todos = [makeTodo({ id: "a", googleEventId: "ev-a" }), makeTodo({ id: "b" })];
    await render(<CalendarConnectionBar todos={todos} />);
    await confirmDisconnect();
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith("구글 캘린더 연동을 해제했어요"),
    );
    expect(mockLoadSnapshot).toHaveBeenCalledWith("uid-1");
    expect(mockDisconnect).toHaveBeenCalledWith([{ id: "a", googleEventId: "ev-a" }], ["ev-gone"], expect.any(Function));
  });

  it("일부가 남으면 놓치지 않게 시스템 창으로 알린다", async () => {
    mockDisconnect.mockResolvedValue({ allDeleted: false });
    await render(<CalendarConnectionBar todos={[]} />);
    await confirmDisconnect();
    await waitFor(() =>
      expect(Alert.alert).toHaveBeenCalledWith(
        "일부 일정이 남아 있어요",
        "연동은 해제했지만 일부 일정이 구글 캘린더에 남아 있을 수 있어요. 구글 캘린더에서 직접 삭제해주세요",
      ),
    );
  });

  it("도중에 실패하면 진행 창을 닫고, 이어서 정리된다고 알리고, 개수만 담아 보고한다", async () => {
    const error = new DisconnectPartialError(new Error("network"), ["ev-0", "ev-1"]);
    mockDisconnect.mockRejectedValue(error);
    await render(<CalendarConnectionBar todos={makeSynced(12)} />);
    await confirmDisconnect();
    expect(mockShowToast).toHaveBeenCalledWith("연동 해제 실패", "다시 해제하면 남은 일정을 이어서 정리해요");
    expect(screen.queryByText("구글 캘린더 연동 해제 중…")).toBeNull();
    expect(mockReportError).toHaveBeenCalledWith(error, "calendar", {
      calendar_step: "disconnect",
      events_total: "12",
      events_deleted: "2",
    });
  });

  it("묶음 실패가 아닌 오류는 삭제 개수를 모른다고 보고한다", async () => {
    const error = new Error("boom");
    mockDisconnect.mockRejectedValue(error);
    await render(<CalendarConnectionBar todos={[]} />);
    await confirmDisconnect();
    expect(mockReportError).toHaveBeenCalledWith(error, "calendar", {
      calendar_step: "disconnect",
      events_total: "0",
      events_deleted: "unknown",
    });
  });
});
