import { describe, it, expect, vi } from "vitest";
import { render as rtlRender, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import TodoChecklist from "../todoChecklist";
import type { Todo } from "../../types";
import type { ProjectCardData } from "../../utils/projectUtils";
import type { ListSection } from "../../utils/listSections";

vi.mock("../../hooks", () => ({
  useUpdateTodo: () => ({ mutate: vi.fn() }),
}));

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "todo-1",
  userId: "user-1",
  title: "제목",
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

const card = (todo: Todo, childTodos: Todo[] = []): ProjectCardData => ({
  todo,
  childTodos,
  progress: 0,
  subtaskInfo: { total: childTodos.length, statusText: "시작 전" },
  overdueInfo: { isOverdue: false, daysOver: 0 },
  recurringMissedCount: 0,
});

const section = (id: ListSection["id"], title: string, cards: ProjectCardData[]) => ({
  section: { id, title, todos: cards.map((c) => c.todo) } as ListSection,
  cards,
});

const render = (ui: ReactElement) => rtlRender(<ToastProvider>{ui}</ToastProvider>);

const handlers = () => ({
  onOpen: vi.fn(),
  onToggleExpand: vi.fn(),
  onEdit: vi.fn(),
  onDelete: vi.fn(),
  onAddChild: vi.fn(),
  onToggleDone: vi.fn(),
  onStatusOpen: vi.fn(),
});

describe("TodoChecklist", () => {
  it("구간 머리에 제목과 개수가 보인다", () => {
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={() => false}
        sections={[
          section("today", "오늘", [
            card(makeTodo({ id: "a", title: "A" })),
            card(makeTodo({ id: "b", title: "B" })),
          ]),
        ]}
      />,
    );
    const group = screen.getByRole("region", { name: /오늘/ });
    expect(within(group).getByRole("heading", { name: /오늘/ })).toHaveTextContent("2");
    expect(within(group).getByText("A")).toBeInTheDocument();
  });

  it("빈 구간은 렌더되지 않는다", () => {
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={() => false}
        sections={[
          section("today", "오늘", [card(makeTodo({ id: "a", title: "A" }))]),
          section("later", "나중에", []),
        ]}
      />,
    );
    expect(screen.queryByRole("heading", { name: /나중에/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /오늘/ })).toBeInTheDocument();
  });

  it("하위 할 일은 펼친 부모 아래에서만 보인다", () => {
    const child = makeTodo({ id: "c", title: "하위 일", parentId: "p" });
    const parent = card(makeTodo({ id: "p", title: "부모" }), [child]);
    const other = card(
      makeTodo({ id: "q", title: "다른 부모" }),
      [makeTodo({ id: "d", title: "숨은 하위", parentId: "q" })],
    );
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={(id) => id === "p"}
        sections={[section("today", "오늘", [parent, other])]}
      />,
    );
    expect(screen.getByText("하위 일")).toBeInTheDocument();
    expect(screen.queryByText("숨은 하위")).not.toBeInTheDocument();
  });

  it("검색 하이라이트 id가 하위 행에 표시된다", () => {
    const hit = makeTodo({ id: "c1", title: "걸림", parentId: "p" });
    const miss = makeTodo({ id: "c2", title: "안 걸림", parentId: "p" });
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={() => true}
        highlightedChildIds={new Set(["c1"])}
        sections={[
          section("today", "오늘", [card(makeTodo({ id: "p", title: "부모" }), [hit, miss])]),
        ]}
      />,
    );
    expect(screen.getByText("걸림").closest("li")).not.toHaveAttribute("data-dimmed");
    expect(screen.getByText("안 걸림").closest("li")).toHaveAttribute("data-dimmed", "true");
  });

  it("sectionAction이 구간 머리에 렌더된다", () => {
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={() => false}
        sectionAction={(s) =>
          s.id === "overdue" ? <button type="button">모두 옮기기</button> : null
        }
        sections={[
          section("overdue", "기한 지남", [card(makeTodo({ id: "a", title: "A" }))]),
          section("today", "오늘", [card(makeTodo({ id: "b", title: "B" }))]),
        ]}
      />,
    );
    expect(screen.getAllByRole("button", { name: "모두 옮기기" })).toHaveLength(1);
  });

  it("완료한 할 일은 지난 날짜여도 '지남' 문구가 없다", () => {
    const done = makeTodo({
      id: "d",
      title: "끝낸 일",
      status: "done",
      dueAt: new Date(2000, 0, 1, 9, 0).toISOString(),
    });
    render(
      <TodoChecklist
        {...handlers()}
        isProjectExpanded={() => false}
        sections={[section("overdue", "기한 지남", [card(done)])]}
      />,
    );
    expect(screen.queryByText(/지남|어제/, { selector: "span" })).not.toBeInTheDocument();
  });
});
