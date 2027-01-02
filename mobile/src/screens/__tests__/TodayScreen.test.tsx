import type { ReactElement } from "react";
import { AppState, Keyboard } from "react-native";
import { render, screen, fireEvent, act } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";

const mockShowToast = jest.fn();
const mockBottomOffset = jest.fn();
jest.mock("../../shared/ui/toast/ToastProvider", () => ({
  FOOTER_BUTTON_HEIGHT: 48,
  useToast: () => ({ show: mockShowToast }),
  useToastBottomOffset: (offset: number) => mockBottomOffset(offset),
}));

const mockUseTodayTodos = jest.fn();
jest.mock("../../hooks/useTodayTodos", () => ({
  useTodayTodos: (...args: unknown[]) => mockUseTodayTodos(...args),
}));

const mockTodos = jest.fn();
jest.mock("../../hooks/useTodos", () => ({ useTodos: () => mockTodos() }));

const mockCreateMutate = jest.fn();
const firstCallbacks = () =>
  mockCreateMutate.mock.calls[0][1] as { onSuccess: () => void; onError: () => void; onSettled: () => void };
let mockCreatePending = false;
jest.mock("../../hooks/useCreateTodo", () => ({
  useCreateTodo: () => ({ mutate: mockCreateMutate, isPending: mockCreatePending }),
}));

const mockMove = jest.fn();
let mockMoveState: { isPending: boolean; notice: unknown } = { isPending: false, notice: null };
jest.mock("../../hooks/useMoveTodosToToday", () => ({
  useMoveTodosToToday: () => ({ move: mockMove, ...mockMoveState }),
}));

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const baseTodo = {
  id: "a",
  userId: "u1",
  title: "오늘 할 일",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

const hookResult = (overrides: Record<string, unknown> = {}) => ({
  dateKind: "today", missedTodos: [], inProgressTodos: [], doneTodos: [], doneCount: 0, totalCount: 0,
  markers: {}, isLoading: false, isError: false, toggleDone: jest.fn(), refetch: jest.fn(), ...overrides,
});

describe("TodayScreen", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0));
    mockTodos.mockReturnValue({ data: [] });
    mockCreatePending = false;
    mockMoveState = { isPending: false, notice: null };
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("로딩 중이면 스켈레톤을 보여준다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [], doneTodos: [], doneCount: 0, totalCount: 0, isLoading: true, isError: false }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    expect(screen.getByTestId("list-skeleton")).toBeTruthy();
  });

  it("항목이 없으면 빈 상태를 보여준다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [], doneTodos: [], doneCount: 0, totalCount: 0, isLoading: false, isError: false }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    expect(screen.getByText("오늘 할 일이 없어요")).toBeTruthy();
  });

  it("진행중 항목을 '남은 일' 섹션에 렌더링한다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [baseTodo], doneTodos: [], doneCount: 0, totalCount: 1, isLoading: false, isError: false }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    expect(screen.getByText("남은 일")).toBeTruthy();
    expect(screen.getByText("오늘 할 일")).toBeTruthy();
  });

  it("항목을 누르면 TodoDetail로 navigate한다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [baseTodo], doneTodos: [], doneCount: 0, totalCount: 1, isLoading: false, isError: false }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    fireEvent.press(screen.getByText("오늘 할 일"));
    expect(mockNavigate).toHaveBeenCalledWith("TodoDetail", { id: "a" });
  });

  it("'할 일 추가' 버튼을 누르면 선택 날짜를 startAt으로 채워 TodoForm으로 navigate한다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [], doneTodos: [], doneCount: 0, totalCount: 0, isLoading: false, isError: false }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    fireEvent.press(screen.getByText("할 일 추가"));
    // beforeEach에서 시스템 시간을 2026-06-15로 고정했으므로 selectedDate의 초기값은
    // toDateKey(new Date())로 "2026-06-15"가 된다. parseLocalDateOnly가 반환하는
    // 로컬 자정 Date를 실행 타임존 그대로 toISOString()한 값과 비교해야 한다
    // (UTC 리터럴을 하드코딩하면 타임존에 따라 하루 밀려 보일 수 있다).
    const expectedStartAt = new Date(2026, 5, 15).toISOString();
    expect(mockNavigate).toHaveBeenCalledWith("TodoForm", { startAt: expectedStartAt });
    expect(mockNavigate.mock.calls[0][1]).not.toHaveProperty("dueAt");
  });

  it("불러오기 실패 시 에러 상태를 보여준다", async () => {
    mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [], doneTodos: [], doneCount: 0, totalCount: 0, isLoading: false, isError: true }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    expect(screen.getByText("할 일을 불러오지 못했어요")).toBeTruthy();
  });

  it("에러 상태에서 '다시 시도'를 누르면 다시 불러온다", async () => {
    const refetch = jest.fn();
    mockUseTodayTodos.mockReturnValue(hookResult({ isError: true, refetch }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByText("다시 시도"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["목록", { inProgressTodos: [baseTodo], totalCount: 1 }],
    ["빈 상태", {}],
  ])("%s에서 당겨서 새로고침하고, 실패하면 화면은 두고 알린다", async (_name, state) => {
    mockShowToast.mockClear();
    const refetch = jest.fn(async () => ({ isError: true }));
    mockUseTodayTodos.mockReturnValue(hookResult({ ...state, refetch }));
    const { TodayScreen } = await import("../TodayScreen");
    await render(<TodayScreen />);
    const control = screen.getByTestId("today-list").props.refreshControl as ReactElement<{ onRefresh: () => Promise<void> }>;
    await act(async () => {
      await control.props.onRefresh();
    });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith("새로고침하지 못했어요", "네트워크 연결을 확인하고 다시 시도해주세요");
    expect(screen.getByTestId("today-list")).toBeTruthy();
  });

  it("실행 취소 안내가 떠 있는 동안 토스트를 그 높이만큼 올리고, 사라지면 되돌린다", async () => {
    mockBottomOffset.mockClear();
    mockUseTodayTodos.mockReturnValue(hookResult());
    mockMoveState = { isPending: false, notice: { message: "2개를 오늘로 옮겼어요", isError: false, onUndo: jest.fn() } };
    const { TodayScreen } = await import("../TodayScreen");
    const view = await render(<TodayScreen />);
    await fireEvent(screen.getByTestId("today-notice"), "layout", { nativeEvent: { layout: { height: 56 } } });
    expect(mockBottomOffset).toHaveBeenLastCalledWith(56);
    // 큰 글자에서 버튼이 기본 48보다 커진 만큼 더 올린다.
    await fireEvent(screen.getByRole("button", { name: "할 일 추가" }), "layout", { nativeEvent: { layout: { height: 68 } } });
    expect(mockBottomOffset).toHaveBeenLastCalledWith(76);

    mockMoveState = { isPending: false, notice: null };
    await view.rerender(<TodayScreen />);
    expect(mockBottomOffset).toHaveBeenLastCalledWith(20);
  });

  describe("섹션 제목", () => {
    const item = (id: string, title: string) => ({ ...baseTodo, id, title });
    const full = (dateKind: string) =>
      hookResult({
        dateKind,
        missedTodos: [item("m", "놓친 항목")],
        inProgressTodos: [item("p", "진행 항목")],
        doneTodos: [{ ...item("d", "끝낸 항목"), status: "done" }],
        totalCount: 2,
        doneCount: 1,
      });

    it("오늘은 놓친 일·남은 일·완료", async () => {
      mockUseTodayTodos.mockReturnValue(full("today"));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      ["놓친 일", "남은 일", "완료"].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
    });

    it("지난 날짜는 못 한 일·완료이고 빠른 입력이 없다", async () => {
      mockUseTodayTodos.mockReturnValue(full("past"));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      expect(screen.getByText("못 한 일")).toBeTruthy();
      expect(screen.getByText("완료")).toBeTruthy();
      expect(screen.queryByText("남은 일")).toBeNull();
      expect(screen.queryByLabelText("빠른 할 일 추가")).toBeNull();
    });

    it("미래 날짜는 남은 일·완료이고 빠른 입력이 있다", async () => {
      mockUseTodayTodos.mockReturnValue(full("future"));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      expect(screen.getByText("남은 일")).toBeTruthy();
      expect(screen.getByLabelText("빠른 할 일 추가")).toBeTruthy();
      expect(screen.getByPlaceholderText("빠르게 할 일 추가")).toBeTruthy();
    });
  });

  describe("놓친 일 목록", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({
      ...baseTodo, id: `m${i}`, title: `놓침${i}`, dueAt: new Date(2026, 5, 14, 9).toISOString(),
    }));

    it("7개면 5개와 '2개 더 보기'를 보이고, 누르면 모두 보인다", async () => {
      mockUseTodayTodos.mockReturnValue(hookResult({ missedTodos: seven }));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      expect(screen.getByText("놓침4")).toBeTruthy();
      expect(screen.queryByText("놓침5")).toBeNull();
      await fireEvent.press(screen.getByText("2개 더 보기"));
      expect(screen.getByText("놓침6")).toBeTruthy();
      expect(screen.queryByText("2개 더 보기")).toBeNull();
    });

    it("각 행에 '어제' 같은 라벨을 보이고 빨간 초과 배지는 없다", async () => {
      mockUseTodayTodos.mockReturnValue(hookResult({ missedTodos: [seven[0]] }));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      expect(screen.getByText("어제")).toBeTruthy();
      expect(screen.queryByTestId("due-badge-m0")).toBeNull();
    });
  });

  describe("오늘로 옮기기", () => {
    const missed = Array.from({ length: 6 }, (_, i) => ({
      ...baseTodo, id: `m${i}`, title: `놓침${i}`, dueAt: new Date(2026, 5, 14, 9).toISOString(),
    }));
    const setup = async (missedTodos: unknown[]) => {
      mockUseTodayTodos.mockReturnValue(hookResult({ missedTodos, inProgressTodos: [baseTodo] }));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
    };

    it("행 버튼은 그 할 일만 옮기고 상세로 가지 않는다", async () => {
      await setup(missed.slice(0, 2));
      await fireEvent.press(screen.getByLabelText("놓침1 오늘로 옮기기"));
      expect(mockMove).toHaveBeenCalledWith([missed[1]]);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it("머리 버튼은 접힌 항목까지 옮기고 전체 개수를 밝힌다", async () => {
      await setup(missed);
      await fireEvent.press(screen.getByText("6개 모두 오늘로 옮기기"));
      expect(mockMove).toHaveBeenCalledWith(missed);
    });

    it("모두 보이면 개수 없이 '모두 오늘로 옮기기'다", async () => {
      await setup(missed.slice(0, 2));
      expect(screen.getByText("모두 오늘로 옮기기")).toBeTruthy();
    });

    it("놓친 일이 아닌 행에는 버튼이 없다", async () => {
      await setup([]);
      expect(screen.queryByText("오늘로")).toBeNull();
    });

    it("옮기는 중에는 눌러도 반응하지 않는다", async () => {
      mockMoveState = { isPending: true, notice: null };
      await setup(missed.slice(0, 1));
      await fireEvent.press(screen.getByLabelText("놓침0 오늘로 옮기기"));
      await fireEvent.press(screen.getByText("모두 오늘로 옮기기"));
      expect(mockMove).not.toHaveBeenCalled();
    });

    it("옮긴 뒤 안내의 '실행 취소'를 누르면 되돌린다", async () => {
      const onUndo = jest.fn();
      mockMoveState = { isPending: false, notice: { message: "1개를 오늘로 옮겼어요", isError: false, onUndo } };
      await setup([]);
      expect(screen.getByText("1개를 오늘로 옮겼어요")).toBeTruthy();
      await fireEvent.press(screen.getByText("실행 취소"));
      expect(onUndo).toHaveBeenCalledTimes(1);
    });

    it("실패 안내에는 실행 취소가 없다", async () => {
      mockMoveState = { isPending: false, notice: { message: "옮기지 못했어요", isError: true } };
      await setup(missed.slice(0, 1));
      expect(screen.getByText("옮기지 못했어요")).toBeTruthy();
      expect(screen.queryByText("실행 취소")).toBeNull();
    });
  });

  describe("빠른 입력", () => {
    const setup = async () => {
      mockUseTodayTodos.mockReturnValue(hookResult());
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      return screen.getByLabelText("빠른 할 일 추가");
    };

    it("제출하면 시작일만 채운 payload로 만든다(order는 루트 형제 최대+1)", async () => {
      mockTodos.mockReturnValue({
        data: [
          { ...baseTodo, id: "r1", order: 4 },
          { ...baseTodo, id: "c1", order: 9, parentId: "r1" },
        ],
      });
      const input = await setup();
      await fireEvent.changeText(input, "  새 일  ");
      await fireEvent(input, "submitEditing");
      expect(mockCreateMutate).toHaveBeenCalledTimes(1);
      expect(mockCreateMutate.mock.calls[0][0]).toEqual({
        title: "새 일",
        description: "",
        priority: "medium",
        startAt: new Date(2026, 5, 15).toISOString(),
        dueAt: null,
        parentId: null,
        order: 5,
      });
    });

    it("공백만이면 만들지 않는다", async () => {
      const input = await setup();
      await fireEvent.changeText(input, "   ");
      await fireEvent(input, "submitEditing");
      expect(mockCreateMutate).not.toHaveBeenCalled();
    });

    it("저장 중 연속 제출은 1건만 만든다", async () => {
      const input = await setup();
      await fireEvent.changeText(input, "a");
      await fireEvent(input, "submitEditing");
      await fireEvent(input, "submitEditing");
      expect(mockCreateMutate).toHaveBeenCalledTimes(1);
    });

    it("성공하면 비우고, 저장 중 새로 친 제목은 지우지 않는다", async () => {
      const input = await setup();
      await fireEvent.changeText(input, "첫째");
      await fireEvent(input, "submitEditing");
      await fireEvent.changeText(input, "둘째");
      await act(async () => {
        firstCallbacks().onSuccess();
        firstCallbacks().onSettled();
      });
      expect(screen.getByLabelText("빠른 할 일 추가").props.value).toBe("둘째");
    });

    it("성공 시 입력이 그대로면 비운다", async () => {
      const input = await setup();
      await fireEvent.changeText(input, "첫째");
      await fireEvent(input, "submitEditing");
      await act(async () => {
        firstCallbacks().onSuccess();
        firstCallbacks().onSettled();
      });
      expect(screen.getByLabelText("빠른 할 일 추가").props.value).toBe("");
    });

    it("실패하면 제목을 남기고 안내하며, 다시 제출할 수 있다", async () => {
      const input = await setup();
      await fireEvent.changeText(input, "실패할 일");
      await fireEvent(input, "submitEditing");
      await act(async () => {
        firstCallbacks().onError();
        firstCallbacks().onSettled();
      });
      expect(screen.getByLabelText("빠른 할 일 추가").props.value).toBe("실패할 일");
      expect(screen.getByText("할 일을 추가하지 못했어요. 다시 시도해 주세요")).toBeTruthy();
      await fireEvent(screen.getByLabelText("빠른 할 일 추가"), "submitEditing");
      expect(mockCreateMutate).toHaveBeenCalledTimes(2);
    });
  });

  describe("빠른 입력 키보드 처리", () => {
    it("빈 칸에서 완료를 누르면 키보드를 닫는다(빈 날엔 달리 닫을 곳이 없다)", async () => {
      const dismiss = jest.spyOn(Keyboard, "dismiss");
      mockUseTodayTodos.mockReturnValue(hookResult());
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      const input = screen.getByLabelText("빠른 할 일 추가");
      await fireEvent.changeText(input, "   ");
      await fireEvent(input, "submitEditing");
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(mockCreateMutate).not.toHaveBeenCalled();
      dismiss.mockRestore();
    });

    it("제목이 있으면 키보드를 닫지 않고 연속 입력을 이어간다", async () => {
      const dismiss = jest.spyOn(Keyboard, "dismiss");
      mockUseTodayTodos.mockReturnValue(hookResult());
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      const input = screen.getByLabelText("빠른 할 일 추가");
      await fireEvent.changeText(input, "할 일");
      await fireEvent(input, "submitEditing");
      expect(dismiss).not.toHaveBeenCalled();
      expect(input.props.submitBehavior).toBe("submit");
      dismiss.mockRestore();
    });

    it("목록은 탭을 살리고 드래그하면 키보드를 닫는다", async () => {
      mockUseTodayTodos.mockReturnValue(hookResult({ inProgressTodos: [baseTodo], totalCount: 1 }));
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      const list = screen.getByTestId("today-list");
      expect(list.props.keyboardShouldPersistTaps).toBe("handled");
      expect(list.props.keyboardDismissMode).toBe("on-drag");
    });
  });

  describe("자정 롤오버", () => {
    let handler: (state: string) => void;
    const remove = jest.fn();
    beforeEach(() => {
      jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, h: (s: string) => void) => {
        handler = h;
        return { remove };
      }) as never);
      mockUseTodayTodos.mockReturnValue(hookResult());
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    const lastArgs = () => mockUseTodayTodos.mock.calls[mockUseTodayTodos.mock.calls.length - 1];

    it("오늘을 보던 중 날짜가 바뀐 채 active로 돌아오면 새 오늘로 옮긴다", async () => {
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      jest.setSystemTime(new Date(2026, 5, 16, 0, 10));
      await act(async () => handler("active"));
      expect(lastArgs()).toEqual(["2026-06-16", "2026-06-16"]);
    });

    it("직접 고른 다른 날짜는 유지한다", async () => {
      const { TodayScreen } = await import("../TodayScreen");
      await render(<TodayScreen />);
      await fireEvent.press(screen.getByLabelText(/^6월 17일/));
      jest.setSystemTime(new Date(2026, 5, 16, 0, 10));
      await act(async () => handler("active"));
      expect(lastArgs()[0]).toBe("2026-06-17");
    });

    it("언마운트하면 리스너를 제거한다", async () => {
      const { TodayScreen } = await import("../TodayScreen");
      const view = await render(<TodayScreen />);
      await view.unmount();
      expect(remove).toHaveBeenCalled();
    });
  });
});
