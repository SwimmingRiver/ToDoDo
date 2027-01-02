import type { ReactElement } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach } from "@jest/globals";

const mockShowToast = jest.fn();
const mockHideToast = jest.fn();
const mockBottomOffset = jest.fn();
jest.mock("../../shared/ui/toast/ToastProvider", () => ({
  FOOTER_BUTTON_HEIGHT: 48,
  useToast: () => ({ show: mockShowToast, hide: mockHideToast }),
  useToastBottomOffset: (offset: number) => mockBottomOffset(offset),
}));

const mockUseTodos = jest.fn();
jest.mock("../../hooks/useTodos", () => ({
  useTodos: () => mockUseTodos(),
}));

const mockUpdateTodoMutate = jest.fn();
let mockUpdateTodoIsPending = false;
const mockToggleDone = jest.fn();
jest.mock("../../hooks/useToggleDone", () => ({ useToggleDone: () => mockToggleDone }));
jest.mock("../../hooks/useUpdateTodo", () => ({
  useUpdateTodo: () => ({ mutate: mockUpdateTodoMutate, isPending: mockUpdateTodoIsPending }),
}));

const mockUseArchivedTodos = jest.fn<(enabled: boolean) => unknown>();
jest.mock("../../hooks/useArchivedTodos", () => ({
  useArchivedTodos: (enabled: boolean) => mockUseArchivedTodos(enabled),
}));

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const rootTodo = (overrides: Record<string, unknown> = {}) => ({
  id: "root-1",
  title: "루트 할 일",
  parentId: null,
  status: "todo",
  priority: "medium",
  order: 0,
  dueAt: null,
  recurrenceId: null,
  recurrence: null,
  ...overrides,
});

const childTodo = (overrides: Record<string, unknown> = {}) => ({
  id: "child-1",
  title: "하위 할 일",
  parentId: "root-1",
  status: "todo",
  priority: "medium",
  order: 0,
  dueAt: null,
  recurrenceId: null,
  recurrence: null,
  ...overrides,
});

describe("TodoListScreen", () => {
  beforeEach(() => {
    mockUpdateTodoMutate.mockReset();
    mockUpdateTodoIsPending = false;
    mockNavigate.mockReset();
    mockUseArchivedTodos.mockReset();
    mockUseArchivedTodos.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
    });
  });

  it("루트 할 일 제목과 할 일 개수를 렌더링한다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.getByText("루트 할 일")).toBeTruthy();
    expect(screen.getByText("할 일 1개")).toBeTruthy();
  });

  it("하위 할 일은 펼치기 전에는 보이지 않다가, 펼치면 보인다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo(), childTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.queryByText("하위 할 일")).toBeNull();

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));

    // RN 테스트 환경에서는 Pressable onPress로 트리거된 상태 갱신이 다음 틱에
    // 반영되어, press 직후 동기 조회로는 아직 못 찾는다(BottomSheet Modal과
    // 동일한 이유). findBy*로 다음 틱까지 기다린다.
    expect(await screen.findByText("하위 할 일")).toBeTruthy();
  });

  it("카드 제목 영역을 탭하면 상세 화면으로 이동한다(펼치기/접기는 화살표 전용)", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo(), childTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-title-root-1"));

    expect(mockNavigate).toHaveBeenCalledWith("TodoDetail", { id: "root-1" });
    expect(screen.queryByText("하위 할 일")).toBeNull();
  });

  it("펼쳤는데 하위 항목이 없으면 안내 문구를 보여준다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));

    expect(await screen.findByText("하위 항목이 없어요")).toBeTruthy();
  });

  it("루트가 done이면 목록에서 완전히 숨겨진다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo({ id: "done-root", title: "완료된 루트", status: "done" })],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.queryByText("완료된 루트")).toBeNull();
    expect(screen.getByText("할 일이 없어요")).toBeTruthy();
  });

  it("루트가 전부 done이면(하위 데이터는 남아있어도) 빈 상태로 표시된다(빈 상태 판정 정정)", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        rootTodo({ id: "done-root", title: "완료된 루트", status: "done" }),
        childTodo({ id: "done-child", title: "완료된 루트의 자식", parentId: "done-root" }),
      ],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.getByText("할 일이 없어요")).toBeTruthy();
    expect(
      screen.getByText("새로운 할 일을 추가하고 생산적인 하루를 시작해보세요!"),
    ).toBeTruthy();
  });

  it("목록 조회에 실패하면 에러 메시지를 보여준다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: true,
      data: undefined,
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.getByText("할 일을 불러오지 못했어요")).toBeTruthy();
  });

  it("반복 배지, 밀린 횟수 배지, 초과 배지를 조건에 맞게 보여준다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [
        rootTodo({
          id: "rec-1",
          title: "반복 할 일",
          recurrenceId: "series-1",
          dueAt: "2020-01-01T00:00:00.000Z",
        }),
        rootTodo({
          id: "rec-missed",
          title: "밀린 형제",
          recurrenceId: "series-1",
          overdueArchived: true,
          dueAt: "2019-12-01T00:00:00.000Z",
        }),
      ],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.getByText("반복")).toBeTruthy();
    expect(screen.getByText("1회 밀림")).toBeTruthy();
    expect(screen.getByText(/일 초과/)).toBeTruthy();
  });

  it("목록 카드에는 삭제 버튼이 없다(삭제는 상세 화면에서만 — 웹 좁은 화면과 동일)", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo(), childTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));
    await screen.findByTestId("child-card-child-1");

    expect(screen.queryByLabelText("프로젝트 삭제")).toBeNull();
    expect(screen.queryByLabelText("할 일 삭제")).toBeNull();
  });

  it("상태 원을 누르면 시트 없이 바로 완료를 바꾼다(루트·하위)", async () => {
    mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo(), childTodo()] });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    await fireEvent.press(screen.getByTestId("status-ring-root-1"));
    expect(mockToggleDone).toHaveBeenLastCalledWith(rootTodo());
    await fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));
    await fireEvent.press(await screen.findByTestId("status-ring-child-1"));
    expect(mockToggleDone).toHaveBeenLastCalledWith(childTodo());
    expect(screen.queryByText("상태 변경")).toBeNull();
  });

  it("루트 상태 원을 길게 누르면 상태 변경 바텀시트가 열린다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.queryByText("상태 변경")).toBeNull();

    fireEvent(screen.getByTestId("status-ring-root-1"), "longPress");

    // RN Modal의 jest 목(mock)은 visible prop이 false→true로 바뀔 때 내부
    // componentDidUpdate가 한 번 더 setState를 거쳐야 렌더링되어, press 직후
    // 동기 조회로는 아직 못 찾는다. waitFor로 다음 틱까지 기다린다.
    await waitFor(() => {
      expect(screen.getByText("상태 변경")).toBeTruthy();
    });
    // "실행 취소" 안내가 시트의 항목을 가리지 않게 닫는다.
    expect(mockHideToast).toHaveBeenCalled();
    expect(mockUpdateTodoMutate).not.toHaveBeenCalled();
  });

  it("바텀시트에서 '진행 중'을 선택하면 useUpdateTodo가 해당 상태로 호출된다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent(screen.getByTestId("status-ring-root-1"), "longPress");
    fireEvent.press(await screen.findByText("진행 중"));

    expect(mockUpdateTodoMutate).toHaveBeenCalledWith({
      id: "root-1",
      fields: { status: "doing", doneAt: null },
    });
  });

  it("바텀시트에서 '완료'를 선택하면 doneAt이 현재 시간으로 설정된다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo({ status: "doing" })],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent(screen.getByTestId("status-ring-root-1"), "longPress");
    // 목록 상단 탭에도 "완료"가 있으므로 바텀시트 안에서 찾는다.
    const sheet = await screen.findByTestId("bottom-sheet-options");
    fireEvent.press(within(sheet).getByText("완료"));

    expect(mockUpdateTodoMutate).toHaveBeenCalledWith({
      id: "root-1",
      fields: { status: "done", doneAt: expect.any(String) },
    });
  });

  it("자식 할 일의 상태 원을 길게 눌러도 같은 바텀시트가 해당 자식 기준으로 열린다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo(), childTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));
    fireEvent(await screen.findByTestId("status-ring-child-1"), "longPress");
    fireEvent.press(await screen.findByText("진행 중"));

    expect(mockUpdateTodoMutate).toHaveBeenCalledWith({
      id: "child-1",
      fields: { status: "doing", doneAt: null },
    });
  });

  it("하위 할 일이 없는 할 일은 자기 상태를 부제와 상태 원에 보여 준다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo({ status: "doing" })],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    expect(screen.getByText("진행 중")).toBeTruthy();
    expect(screen.getByTestId("status-ring-root-1").props.accessibilityValue).toEqual({ text: "진행 중" });
  });

  it("이전 상태 변경이 진행 중이면 상태 원을 길게 눌러도 바텀시트가 열리지 않는다(더블탭 방지)", async () => {
    mockUpdateTodoIsPending = true;
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent(screen.getByTestId("status-ring-root-1"), "longPress");

    expect(screen.queryByText("상태 변경")).toBeNull();
    expect(mockUpdateTodoMutate).not.toHaveBeenCalled();
  });

  it("자식의 편집 버튼을 누르면 그 자식의 상세 화면으로 이동한다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo(), childTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));
    fireEvent.press(await screen.findByTestId("edit-child-child-1"));

    expect(mockNavigate).toHaveBeenCalledWith("TodoDetail", { id: "child-1" });
    expect(mockUpdateTodoMutate).not.toHaveBeenCalled();
  });

  it("펼친 카드의 하위 할 일 추가 버튼을 누르면 TodoForm으로 parentId와 함께 이동한다", async () => {
    mockUseTodos.mockReturnValue({
      isLoading: false,
      isError: false,
      data: [rootTodo()],
    });

    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);

    fireEvent.press(screen.getByTestId("toggle-expand-chevron-root-1"));
    fireEvent.press(await screen.findByLabelText("하위 할 일 추가"));

    expect(mockNavigate).toHaveBeenCalledWith("TodoForm", { parentId: "root-1" });
  });

  it("「AI로 계획」 버튼이 「할 일 추가」 옆에 보이고, 누르면 AiPlan으로 이동", async () => {
    mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo()] });
    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);
    expect(screen.getByLabelText("할 일 추가")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("AI로 계획"));
    expect(mockNavigate).toHaveBeenCalledWith("AiPlan");
  });

  it("빈 상태에서도 웹과 같이 푸터의 「AI로 계획」은 유지되고 EmptyState 액션에는 없다", async () => {
    mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [] });
    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);
    expect(screen.getAllByLabelText("AI로 계획")).toHaveLength(1);
    await fireEvent.press(screen.getByText("새 할 일 추가"));
    expect(mockNavigate).toHaveBeenCalledWith("TodoForm");
  });

  describe("검색·우선순위 필터(웹 #256과 같은 규칙)", () => {
    it("검색어는 제목·설명에서 찾고, 결과 수와 「검색 취소」를 보여준다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "a", title: "장보기" }),
          rootTodo({ id: "b", title: "B", description: "마트 장보기 목록" }),
          rootTodo({ id: "c", title: "운동" }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.changeText(screen.getByTestId("todo-search-input"), "장보기");

      expect(await screen.findByText("할 일 2개")).toBeTruthy();
      expect(screen.queryByText("운동")).toBeNull();
      expect(screen.getByText("검색 취소")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("todo-search-reset"));
      expect(await screen.findByText("할 일 3개")).toBeTruthy();
    });

    it("하위만 걸리면 부모 카드가 자동으로 펼쳐지고 안 걸린 하위는 흐리게 보인다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "p", title: "이사 준비" }),
          childTodo({ id: "c1", title: "짐 싸기", parentId: "p" }),
          childTodo({ id: "c2", title: "전입 신고", parentId: "p" }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.changeText(screen.getByTestId("todo-search-input"), "전입");

      expect(await screen.findByText("전입 신고")).toBeTruthy();
      expect(screen.getByText("이사 준비")).toBeTruthy();
      expect(screen.getByTestId("child-card-c1")).toHaveStyle({ opacity: 0.45 });
      expect(screen.getByTestId("child-card-c2")).not.toHaveStyle({ opacity: 0.45 });

      // 자동 펼침도 화살표로 접을 수 있다
      await fireEvent.press(screen.getByTestId("toggle-expand-chevron-p"));
      await waitFor(() => expect(screen.queryByText("전입 신고")).toBeNull());
    });

    it("우선순위 칩은 여러 개 켤 수 있고, 칩이 켜져 있으면 버튼이 「필터 해제」다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "h", title: "높은 일", priority: "high" }),
          rootTodo({ id: "m", title: "보통 일", priority: "medium" }),
          rootTodo({ id: "l", title: "낮은 일", priority: "low" }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.press(screen.getByTestId("priority-filter-high"));
      expect(await screen.findByText("할 일 1개")).toBeTruthy();
      await fireEvent.press(screen.getByTestId("priority-filter-low"));
      expect(await screen.findByText("할 일 2개")).toBeTruthy();
      expect(screen.queryByText("보통 일")).toBeNull();
      expect(screen.getByText("필터 해제")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("todo-search-reset"));
      expect(await screen.findByText("할 일 3개")).toBeTruthy();
    });

    it("걸리는 게 없으면 검색 빈 상태를 보여주고, 버튼으로 검색어와 칩을 함께 지운다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [rootTodo({ id: "a", title: "장보기", priority: "low" })],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.press(screen.getByTestId("priority-filter-high"));
      await fireEvent.changeText(screen.getByTestId("todo-search-input"), "없는말");

      expect(await screen.findByText("검색 결과가 없어요")).toBeTruthy();
      expect(screen.getByText('"없는말"에 대한 결과를 찾지 못했어요')).toBeTruthy();

      // 결과 줄과 빈 상태에 같은 문구가 있다 — 빈 상태 버튼(접근성 이름이 있는 쪽)을 누른다
      await fireEvent.press(screen.getByLabelText("필터 해제"));
      expect(await screen.findByText("할 일 1개")).toBeTruthy();
      expect(screen.getByTestId("todo-search-input").props.value).toBe("");
    });
  });

  describe("완료 탭", () => {
    // 날짜는 지금 기준 로컬 생성자로 만든다(절대 날짜·UTC 리터럴 금지)
    const now = new Date();
    const thisMonthIso = (day: number) =>
      new Date(now.getFullYear(), now.getMonth(), day, 9, 0, 0).toISOString();
    const lastMonthIso = (day: number) =>
      new Date(now.getFullYear(), now.getMonth() - 1, day, 9, 0, 0).toISOString();
    const monthLabel = (offset: number) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
    };

    it("탭을 열기 전에는 보관분을 읽지 않고, 열면 읽는다", async () => {
      mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo()] });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      expect(mockUseArchivedTodos).toHaveBeenCalled();
      expect(mockUseArchivedTodos.mock.calls.every(([enabled]) => enabled === false)).toBe(true);

      await fireEvent.press(screen.getByTestId("list-tab-done"));
      await waitFor(() => expect(mockUseArchivedTodos).toHaveBeenLastCalledWith(true));
    });

    it("최근 완료와 보관분을 합쳐 월별로 보여주고, 반복은 시리즈·월당 한 장이다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "active", title: "아직 남은 일" }),
          rootTodo({ id: "d1", title: "보고서 제출", status: "done", doneAt: thisMonthIso(1) }),
          rootTodo({
            id: "r1",
            title: "물 마시기",
            status: "done",
            recurrenceId: "s1",
            doneAt: thisMonthIso(1),
          }),
        ],
      });
      mockUseArchivedTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({
            id: "r0",
            title: "물 마시기",
            status: "done",
            recurrenceId: "s1",
            doneAt: thisMonthIso(1),
          }),
          rootTodo({ id: "old", title: "이사", status: "done", doneAt: lastMonthIso(2) }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.press(screen.getByTestId("list-tab-done"));

      expect(await screen.findByText(monthLabel(0))).toBeTruthy();
      expect(screen.getByText(monthLabel(-1))).toBeTruthy();
      expect(screen.getByText("보고서 제출")).toBeTruthy();
      expect(screen.getByText("이사")).toBeTruthy();
      expect(screen.getAllByText("물 마시기")).toHaveLength(1);
      expect(screen.getByText("2회 완료")).toBeTruthy();
      expect(screen.queryByText("아직 남은 일")).toBeNull();
      // 완료 탭은 읽기 전용 — 추가 버튼·AI 버튼이 없다
      expect(screen.queryByLabelText("할 일 추가")).toBeNull();
      expect(screen.queryByLabelText("AI로 계획")).toBeNull();
    });

    it("완료 카드는 눌러도 상세로 가지 않고 펼치기만 하며 상태 원이 없다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "d1", title: "보고서 제출", status: "done", doneAt: thisMonthIso(1) }),
          childTodo({ id: "dc", title: "초안 쓰기", parentId: "d1", status: "done" }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);
      await fireEvent.press(screen.getByTestId("list-tab-done"));

      await fireEvent.press(await screen.findByTestId("completed-card-toggle-d1"));

      expect(await screen.findByText("초안 쓰기")).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(screen.queryByTestId("status-ring-d1")).toBeNull();
    });

    it("검색어는 탭을 바꿔도 유지되고 완료 탭에도 적용된다", async () => {
      mockUseTodos.mockReturnValue({
        isLoading: false,
        isError: false,
        data: [
          rootTodo({ id: "d1", title: "보고서 제출", status: "done", doneAt: thisMonthIso(1) }),
          rootTodo({ id: "d2", title: "운동", status: "done", doneAt: thisMonthIso(1) }),
        ],
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.changeText(screen.getByTestId("todo-search-input"), "보고서");
      await fireEvent.press(screen.getByTestId("list-tab-done"));

      expect(await screen.findByText("보고서 제출")).toBeTruthy();
      expect(screen.queryByText("운동")).toBeNull();
      expect(screen.getByTestId("todo-search-input").props.value).toBe("보고서");
    });

    it("완료가 없으면 빈 상태를 보여준다", async () => {
      mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo()] });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);
      await fireEvent.press(screen.getByTestId("list-tab-done"));
      expect(await screen.findByText("완료한 할 일이 아직 없어요")).toBeTruthy();
    });

    it("보관분을 못 읽으면 「아직 없다」고 단정하지 않고 안내만 보여준다", async () => {
      mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo()] });
      mockUseArchivedTodos.mockReturnValue({ data: undefined, isLoading: false, isError: true });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);
      await fireEvent.press(screen.getByTestId("list-tab-done"));
      expect(await screen.findByText("지난 기록을 불러오지 못했어요")).toBeTruthy();
      expect(screen.queryByText("완료한 할 일이 아직 없어요")).toBeNull();
    });
  });

  describe("다시 불러오기", () => {
    type RefreshElement = ReactElement<{ onRefresh: () => Promise<void> }>;
    const pull = async () => {
      const control = screen.getByTestId("todo-list-scroll").props.refreshControl as RefreshElement;
      await act(async () => {
        await control.props.onRefresh();
      });
    };

    it("불러오기에 실패하면 '다시 시도'로 다시 불러온다", async () => {
      const refetch = jest.fn();
      mockUseTodos.mockReturnValue({ isLoading: false, isError: true, data: undefined, refetch });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await fireEvent.press(screen.getByText("다시 시도"));

      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("새로고침만 실패했으면 보이던 목록을 그대로 둔다", async () => {
      mockUseTodos.mockReturnValue({ isLoading: false, isError: true, data: [rootTodo()], refetch: jest.fn() });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      expect(screen.getByText("루트 할 일")).toBeTruthy();
      expect(screen.queryByText("할 일을 불러오지 못했어요")).toBeNull();
    });

    it("남은 일 탭에서 당기면 할 일만, 완료 탭에서 당기면 보관분까지 다시 읽는다", async () => {
      mockShowToast.mockClear();
      const refetch = jest.fn(async () => ({ isError: false }));
      const refetchArchived = jest.fn(async () => ({ isError: false }));
      mockUseTodos.mockReturnValue({ isLoading: false, isError: false, data: [rootTodo()], refetch });
      mockUseArchivedTodos.mockReturnValue({
        data: [], isLoading: false, isError: false, refetch: refetchArchived,
      });
      const { TodoListScreen } = await import("../TodoListScreen");
      await render(<TodoListScreen />);

      await pull();
      expect(refetch).toHaveBeenCalledTimes(1);
      expect(refetchArchived).not.toHaveBeenCalled();

      await fireEvent.press(screen.getByText("완료"));
      await pull();
      expect(refetch).toHaveBeenCalledTimes(2);
      expect(refetchArchived).toHaveBeenCalledTimes(1);
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  it("하단 버튼이 두 줄로 커지면 그만큼 토스트를 올리고, 완료 탭에서는 되돌린다", async () => {
    mockUseTodos.mockReturnValue({ data: [rootTodo()], isLoading: false, isError: false, refetch: jest.fn() });
    const { TodoListScreen } = await import("../TodoListScreen");
    await render(<TodoListScreen />);
    await fireEvent(screen.getByTestId("list-footer"), "layout", { nativeEvent: { layout: { height: 48 } } });
    expect(mockBottomOffset).toHaveBeenLastCalledWith(0);
    await fireEvent(screen.getByTestId("list-footer"), "layout", { nativeEvent: { layout: { height: 128 } } });
    expect(mockBottomOffset).toHaveBeenLastCalledWith(80);

    await fireEvent.press(screen.getByText("완료"));
    expect(mockBottomOffset).toHaveBeenLastCalledWith(0);
  });
});
