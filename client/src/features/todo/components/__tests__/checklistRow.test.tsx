import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import { setupUser } from "@/test/setupUser";
import ChecklistRow from "../checklistRow";
import type { Todo } from "../../types";
import type { ProjectCardData } from "../../utils/projectUtils";

const updateMutate = vi.fn();
vi.mock("../../hooks", () => ({
  useUpdateTodo: () => ({ mutate: updateMutate }),
}));

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "todo-1",
  userId: "user-1",
  title: "분기 보고서",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: "2026-06-14T00:00:00.000Z",
  updatedAt: "2026-06-14T00:00:00.000Z",
  ...overrides,
});

const makeData = (overrides: Partial<ProjectCardData> = {}): ProjectCardData => ({
  todo: makeTodo(),
  childTodos: [],
  progress: 0,
  subtaskInfo: { total: 0, statusText: "시작 전" },
  overdueInfo: { isOverdue: false, daysOver: 0 },
  recurringMissedCount: 0,
  ...overrides,
});

const renderRow = (ui: React.ReactElement) => render(<ToastProvider>{ui}</ToastProvider>);

const setup = (
  data: ProjectCardData,
  props: Partial<Parameters<typeof ChecklistRow>[0]> = {},
) => {
  const handlers = {
    onOpen: vi.fn(),
    onToggleExpand: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onAddChild: vi.fn(),
    onToggleDone: vi.fn(),
    onStatusOpen: vi.fn(),
  };
  const user = setupUser();
  renderRow(
    <ChecklistRow data={data} isExpanded={false} {...handlers} {...props} />,
  );
  return { user, ...handlers };
};

beforeEach(() => {
  updateMutate.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0));
});
afterEach(() => vi.useRealTimers());

describe("ChecklistRow", () => {
  it("제목을 누르면 onOpen이 해당 할 일로 호출된다", async () => {
    const data = makeData();
    const { user, onOpen } = setup(data);
    await user.click(screen.getByRole("button", { name: "분기 보고서" }));
    expect(onOpen).toHaveBeenCalledWith(data.todo);
  });

  it("더보기 메뉴의 수정·삭제·하위 추가가 각 콜백을 부른다", async () => {
    const data = makeData();
    const { user, onEdit, onDelete, onAddChild } = setup(data);

    await user.click(screen.getByRole("button", { name: /메뉴$/ }));
    await user.click(screen.getByRole("menuitem", { name: "수정" }));
    expect(onEdit).toHaveBeenCalledWith(data.todo);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /메뉴$/ }));
    await user.click(screen.getByRole("menuitem", { name: "하위 할 일 추가" }));
    expect(onAddChild).toHaveBeenCalledWith("todo-1");

    await user.click(screen.getByRole("button", { name: /메뉴$/ }));
    await user.click(screen.getByRole("menuitem", { name: "삭제" }));
    expect(onDelete).toHaveBeenCalledWith("todo-1");
  });

  it("반복 회차는 하위 할 일 추가 항목이 비활성이다", async () => {
    const data = makeData({
      todo: makeTodo({
        recurrenceId: "rec-1",
        recurrence: { type: "daily", endType: "indefinite" },
      }),
    });
    const { user, onAddChild } = setup(data);
    await user.click(screen.getByRole("button", { name: /메뉴$/ }));
    const item = screen.getByRole("menuitem", { name: "하위 할 일 추가" });
    expect(item).toHaveAttribute("aria-disabled", "true");
    await user.click(item);
    expect(onAddChild).not.toHaveBeenCalled();
  });

  it("우선순위 높음에만 !가 보인다", () => {
    const { unmount } = renderRow(
      <ChecklistRow
        data={makeData({ todo: makeTodo({ priority: "high" }) })}
        isExpanded={false}
        onOpen={vi.fn()}
        onToggleExpand={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddChild={vi.fn()}
        onToggleDone={vi.fn()}
        onStatusOpen={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("우선순위 높음")).toHaveTextContent("!");
    unmount();
    setup(makeData());
    expect(screen.queryByLabelText("우선순위 높음")).not.toBeInTheDocument();
  });

  it("rowAction이 행 안에 렌더된다", () => {
    setup(makeData(), {
      rowAction: (todo) => <button type="button">옮기기 {todo.id}</button>,
    });
    expect(screen.getByRole("button", { name: "옮기기 todo-1" })).toBeInTheDocument();
  });

  it("원을 누르면 시트 없이 바로 onToggleDone이 불린다", async () => {
    const data = makeData();
    const { user, onToggleDone } = setup(data);
    await user.click(screen.getByRole("checkbox", { name: "분기 보고서 완료 처리" }));
    expect(onToggleDone).toHaveBeenCalledWith(data.todo);
    expect(screen.queryByText("상태 변경")).not.toBeInTheDocument();
    expect(updateMutate).not.toHaveBeenCalled();
  });

  it("원은 완료 여부를 체크 상태로, 진행 중은 이름으로 알린다", () => {
    const { unmount } = renderRow(
      <ChecklistRow
        data={makeData({ todo: makeTodo({ status: "done" }) })}
        isExpanded={false}
        onOpen={vi.fn()}
        onToggleExpand={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddChild={vi.fn()}
        onToggleDone={vi.fn()}
        onStatusOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole("checkbox")).toBeChecked();
    unmount();
    setup(makeData({ todo: makeTodo({ status: "doing" }) }));
    const ring = screen.getByRole("checkbox", { name: "분기 보고서 완료 처리, 지금: 진행 중" });
    expect(ring).not.toBeChecked();
  });

  it("더보기 메뉴의 '상태 변경'에서 진행 중으로 바꾼다", async () => {
    const data = makeData();
    const { user, onStatusOpen } = setup(data);
    await user.click(screen.getByRole("button", { name: /메뉴$/ }));
    await user.click(screen.getByRole("menuitem", { name: "상태 변경" }));
    expect(onStatusOpen).toHaveBeenCalledTimes(1);
    await user.click(await screen.findByText("진행 중"));
    expect(updateMutate).toHaveBeenCalledTimes(1);
    expect(updateMutate.mock.calls[0][0]).toEqual({ ...data.todo, status: "doing" });
  });

  it("원은 제목 버튼과 별개로 포커스되고 제목 클릭은 완료하지 않는다", async () => {
    const { user, onOpen, onToggleDone } = setup(makeData());
    screen.getByRole("checkbox").focus();
    await user.tab();
    const title = screen.getByRole("button", { name: "분기 보고서" });
    expect(title).toHaveFocus();
    await user.click(title);
    expect(onOpen).toHaveBeenCalled();
    expect(onToggleDone).not.toHaveBeenCalled();
  });

  it("하위 행도 원으로 완료하고 메뉴에서 상태를 바꾼다", async () => {
    const child = makeTodo({ id: "c1", title: "하위", parentId: "todo-1" });
    const { user, onToggleDone } = setup(makeData({ childTodos: [child] }), { isExpanded: true });
    await user.click(screen.getByRole("checkbox", { name: "하위 완료 처리" }));
    expect(onToggleDone).toHaveBeenCalledWith(child);
    await user.click(screen.getByRole("button", { name: "하위 메뉴" }));
    await user.click(screen.getByRole("menuitem", { name: "상태 변경" }));
    await user.click(await screen.findByText("진행 중"));
    expect(updateMutate.mock.calls[0][0]).toEqual({ ...child, status: "doing" });
  });

  it("하위가 있으면 진행 1/2 토글이 보이고 누르면 onToggleExpand를 부른다", async () => {
    const data = makeData({
      childTodos: [
        makeTodo({ id: "c1", title: "하나", parentId: "todo-1", status: "done" }),
        makeTodo({ id: "c2", title: "둘", parentId: "todo-1" }),
      ],
    });
    const { user, onToggleExpand } = setup(data);
    const toggle = screen.getByRole("button", { name: "하위 할 일 펼치기" });
    expect(toggle).toHaveTextContent("1/2");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(onToggleExpand).toHaveBeenCalledWith("todo-1");
  });

  it("반복이면 반복 표시와 'N회 밀림'이 보인다", () => {
    setup(
      makeData({
        todo: makeTodo({ recurrenceId: "rec-1" }),
        recurringMissedCount: 3,
      }),
    );
    expect(screen.getByText("반복")).toBeInTheDocument();
    expect(screen.getByText("3회 밀림")).toBeInTheDocument();
  });

  it("지난 마감은 'N일 지남', 오늘 시각은 HH:MM으로 보인다", () => {
    const overdue = new Date(2026, 11, 0, 9, 0, 0).toISOString(); // 11월 30일
    const { unmount } = renderRow(
      <ChecklistRow
        data={makeData({
          todo: makeTodo({ dueAt: overdue }),
          overdueInfo: { isOverdue: true, daysOver: 3 },
        })}
        isExpanded={false}
        onOpen={vi.fn()}
        onToggleExpand={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onAddChild={vi.fn()}
        onToggleDone={vi.fn()}
        onStatusOpen={vi.fn()}
      />,
    );
    expect(screen.getByText("3일 지남")).toBeInTheDocument();
    unmount();
    setup(makeData({ todo: makeTodo({ dueAt: new Date(2026, 11, 3, 18, 0, 0).toISOString() }) }));
    expect(screen.getByText("18:00")).toBeInTheDocument();
  });

  it("펼치면 하위 행이 부모 아래에 보이고 검색에 안 걸린 하위는 data-dimmed가 붙는다", () => {
    const data = makeData({
      childTodos: [
        makeTodo({ id: "c1", title: "걸린 하위", parentId: "todo-1" }),
        makeTodo({ id: "c2", title: "안 걸린 하위", parentId: "todo-1" }),
      ],
    });
    setup(data, { isExpanded: true, highlightedChildIds: new Set(["c1"]) });
    const list = screen.getByRole("list", { name: "하위 할 일" });
    const hit = within(list).getByText("걸린 하위").closest("li")!;
    const miss = within(list).getByText("안 걸린 하위").closest("li")!;
    expect(hit).not.toHaveAttribute("data-dimmed");
    expect(miss).toHaveAttribute("data-dimmed", "true");
  });

  describe("지남 표시", () => {
    const past = (days: number) => new Date(2026, 11, 3 - days, 9, 0, 0).toISOString();

    it("완료한 할 일은 날짜가 지나도 '지남' 문구를 보이지 않는다", () => {
      setup(makeData({ todo: makeTodo({ status: "done", dueAt: past(3) }) }));
      expect(screen.queryByText(/지남|어제/)).not.toBeInTheDocument();
    });

    it("하위만 지난 부모는 '하위 지남' 단서를 붉게 보인다", () => {
      setup(
        makeData({
          todo: makeTodo({ dueAt: new Date(2026, 11, 20, 9, 0).toISOString() }),
          childTodos: [makeTodo({ id: "c1", parentId: "todo-1", dueAt: past(2) })],
          overdueInfo: { isOverdue: true, daysOver: 2 },
        }),
      );
      const clue = screen.getByText("하위 지남");
      expect(clue).toBeInTheDocument();
      expect(getComputedStyle(clue).fontWeight).toBe("600");

    });

    it("부모 자신이 지났으면 날짜 문구가 있어 '하위 지남'은 중복해 붙지 않는다", () => {
      setup(
        makeData({
          todo: makeTodo({ dueAt: past(3) }),
          overdueInfo: { isOverdue: true, daysOver: 3 },
        }),
      );
      expect(screen.getByText("3일 지남")).toBeInTheDocument();
      expect(screen.queryByText("하위 지남")).not.toBeInTheDocument();
    });

    it("시작일만 있고 지난 할 일은 '지남' 문구와 붉은 색이 같은 기준을 따른다", () => {
      setup(makeData({ todo: makeTodo({ startAt: past(2), dueAt: null }) }));
      const text = screen.getByText("2일 지남");
      expect(getComputedStyle(text).fontWeight).toBe("600");
    });

    it("지난 날짜가 없으면 붉은 강조가 없다", () => {
      setup(makeData({ todo: makeTodo({ dueAt: new Date(2026, 11, 3, 18, 0).toISOString() }) }));
      expect(getComputedStyle(screen.getByText("18:00")).fontWeight).not.toBe("600");
    });
  });
});
