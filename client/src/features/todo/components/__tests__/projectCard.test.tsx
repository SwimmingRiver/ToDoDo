import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import { setupUser } from "@/test/setupUser";
import ProjectCard from "../projectCard";
import type { Todo } from "../../types";
import type { ProjectCardData } from "../../utils/projectUtils";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

type MutateOptions = { onSuccess?: () => void; onError?: () => void };

const updateMutate = vi.fn();
const deleteMutate = vi.fn();

// projectCard(및 그 안에서 렌더되는 childTodoCard)는 리스트 행이라, 실제로 쓰는 mutation만
// useUpdateTodo/useDeleteTodo로 독립적으로 호출한다 — 행 개수만큼 불필요한 mutation·쿼리
// 옵저버가 생기는 걸 막기 위함이다(CLAUDE.md 컨벤션).
vi.mock("../../hooks", () => ({
  useUpdateTodo: () => ({ mutate: updateMutate }),
  useDeleteTodo: () => ({ mutate: deleteMutate }),
}));

const isTabletMock = vi.fn(() => false);
vi.mock("@/shared/hooks/useMediaQuery", () => ({
  default: () => isTabletMock(),
}));

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "project-1",
  userId: "user-1",
  title: "프로젝트 A",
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

const renderCard = (
  props: Partial<Parameters<typeof ProjectCard>[0]> & { data: ProjectCardData },
) =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <ProjectCard
          isExpanded={false}
          onCardClick={vi.fn()}
          onToggleExpand={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onAddChild={vi.fn()}
          {...props}
        />
      </MemoryRouter>
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  isTabletMock.mockReturnValue(false);
  updateMutate.mockImplementation(
    (_payload: Todo, options?: MutateOptions) => {
      options?.onSuccess?.();
    },
  );
  deleteMutate.mockImplementation((_id: string, options?: MutateOptions) => {
    options?.onSuccess?.();
  });
});

describe("ProjectCard 기본 렌더링", () => {
  it("제목과 부제(할 일 개수 + 상태)를 표시한다", () => {
    renderCard({
      data: makeData({
        subtaskInfo: { total: 3, statusText: "진행 중" },
      }),
    });

    expect(screen.getByText("프로젝트 A")).toBeInTheDocument();
    expect(screen.getByText("하위 할 일 3개 · 진행 중")).toBeInTheDocument();
  });

  it("하위 항목이 없으면 개수 없이 상태 문구만 표시한다", () => {
    renderCard({ data: makeData({ subtaskInfo: { total: 0, statusText: "시작 전" } }) });
    expect(screen.getByText("시작 전")).toBeInTheDocument();
  });

  it("카드 헤더를 클릭하면 onCardClick이 todo와 함께 호출된다", async () => {
    const user = setupUser();
    const onCardClick = vi.fn();
    const data = makeData();
    renderCard({ data, onCardClick });

    await user.click(screen.getByText("프로젝트 A"));

    expect(onCardClick).toHaveBeenCalledWith(data.todo);
  });
});

describe("ProjectCard 상태·마감 표시", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 14, 9, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const inDays = (days: number) => new Date(2026, 5, 14 + days, 0, 0).toISOString();

  it("마감이 남았으면 부제에 남은 기간을 보여준다", () => {
    renderCard({
      data: makeData({ todo: makeTodo({ dueAt: inDays(3) }) }),
    });
    expect(screen.getByText("시작 전 · 마감 D-3")).toBeInTheDocument();
  });

  it("완료했거나 기한이 지났으면 부제에 마감을 붙이지 않는다(초과는 배지로 보여준다)", () => {
    const { unmount } = renderCard({
      data: makeData({
        todo: makeTodo({ status: "done", dueAt: inDays(3) }),
        subtaskInfo: { total: 0, statusText: "완료" },
      }),
    });
    expect(screen.getByText("완료")).toBeInTheDocument();
    expect(screen.queryByText(/마감/)).not.toBeInTheDocument();
    unmount();

    renderCard({
      data: makeData({
        todo: makeTodo({ dueAt: inDays(-2) }),
        overdueInfo: { isOverdue: true, daysOver: 2 },
      }),
    });
    expect(screen.queryByText(/마감/)).not.toBeInTheDocument();
    expect(screen.getByText("2일 초과")).toBeInTheDocument();
  });

  it("상태 버튼 이름에 지금 상태가 들어간다", () => {
    renderCard({
      data: makeData({
        todo: makeTodo({ status: "doing" }),
        subtaskInfo: { total: 0, statusText: "진행 중" },
      }),
    });
    expect(
      screen.getByRole("button", { name: "상태 변경, 지금: 진행 중" }),
    ).toBeInTheDocument();
  });
});

describe("ProjectCard 키보드 접근", () => {
  it("제목은 버튼이라 키보드로 상세에 들어갈 수 있다", async () => {
    const user = setupUser();
    const onCardClick = vi.fn();
    const data = makeData();
    renderCard({ data, onCardClick });

    screen.getByRole("button", { name: "프로젝트 A" }).focus();
    await user.keyboard("{Enter}");

    expect(onCardClick).toHaveBeenCalledTimes(1);
    expect(onCardClick).toHaveBeenCalledWith(data.todo);
  });
});

describe("ProjectCard 초과/반복 배지", () => {
  it("기한 초과 상태면 초과 배지를 보여준다", () => {
    renderCard({
      data: makeData({ overdueInfo: { isOverdue: true, daysOver: 4 } }),
    });
    expect(screen.getByText("4일 초과")).toBeInTheDocument();
  });

  it("기한 초과가 아니면 초과 배지를 보여주지 않는다", () => {
    renderCard({
      data: makeData({ overdueInfo: { isOverdue: false, daysOver: 0 } }),
    });
    expect(screen.queryByText(/일 초과/)).not.toBeInTheDocument();
  });

  it("반복 할 일이면 반복 배지와 밀림 배지를 보여준다", () => {
    renderCard({
      data: makeData({
        todo: makeTodo({ recurrenceId: "series-1" }),
        recurringMissedCount: 2,
      }),
    });
    expect(screen.getByText("반복")).toBeInTheDocument();
    expect(screen.getByText("2회 밀림")).toBeInTheDocument();
  });

  it("반복 할 일이 아니면 반복 배지를 보여주지 않는다", () => {
    renderCard({ data: makeData({ todo: makeTodo({ recurrenceId: null }) }) });
    expect(screen.queryByText("반복")).not.toBeInTheDocument();
  });
});

describe("ProjectCard 상태 변경", () => {
  it("상태 점을 클릭하면 상태 변경 바텀시트가 열리고, 선택하면 updateTodo가 호출된다", async () => {
    const user = setupUser();
    renderCard({ data: makeData() });

    await user.click(screen.getByRole("button", { name: /^상태 변경/ }));
    expect(screen.getByText("상태 변경")).toBeInTheDocument();

    await user.click(screen.getByText("완료"));

    expect(updateMutate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "done" }),
      expect.any(Object),
    );
    expect(await screen.findByText('"프로젝트 A" 상태가 변경됐어요')).toBeInTheDocument();
  });

  it("상태 점 클릭은 카드 클릭(onCardClick)으로 전파되지 않는다", async () => {
    const user = setupUser();
    const onCardClick = vi.fn();
    renderCard({ data: makeData(), onCardClick });

    await user.click(screen.getByRole("button", { name: /^상태 변경/ }));

    expect(onCardClick).not.toHaveBeenCalled();
  });
});

describe("ProjectCard 삭제/하위 추가 (데스크톱)", () => {
  it("삭제 버튼을 클릭하면 onDelete가 호출되고 onCardClick은 호출되지 않는다", async () => {
    const user = setupUser();
    const onDelete = vi.fn();
    const onCardClick = vi.fn();
    renderCard({ data: makeData(), onDelete, onCardClick });

    await user.click(screen.getByLabelText("할 일 삭제"));

    expect(onDelete).toHaveBeenCalledWith("project-1");
    expect(onCardClick).not.toHaveBeenCalled();
  });

  it("하위 작업 추가 버튼을 클릭하면 onAddChild가 호출된다", async () => {
    const user = setupUser();
    const onAddChild = vi.fn();
    renderCard({ data: makeData(), onAddChild });

    await user.click(screen.getByLabelText("하위 작업 추가"));

    expect(onAddChild).toHaveBeenCalledWith("project-1");
  });

  it("반복 할 일이면 하위 작업 추가 버튼이 비활성화된다", () => {
    renderCard({
      data: makeData({ todo: makeTodo({ recurrence: { type: "daily", endType: "indefinite" } }) }),
    });

    expect(screen.getByLabelText("하위 작업 추가")).toBeDisabled();
  });

  it("펼치기 버튼을 클릭하면 onToggleExpand가 호출된다", async () => {
    const user = setupUser();
    const onToggleExpand = vi.fn();
    renderCard({ data: makeData(), onToggleExpand });

    await user.click(screen.getByLabelText("하위 할 일 펼치기"));

    expect(onToggleExpand).toHaveBeenCalledWith("project-1");
  });

  it("펼쳐진 상태에서 하위 항목이 없으면 안내 문구를 보여준다", () => {
    renderCard({ data: makeData(), isExpanded: true });
    expect(screen.getByText("하위 항목이 없어요")).toBeInTheDocument();
  });

  it("펼쳐진 상태에서 하위 항목이 있으면 각 항목을 렌더링한다", () => {
    const child = makeTodo({ id: "child-1", title: "하위 작업 1", parentId: "project-1" });
    renderCard({ data: makeData({ childTodos: [child] }), isExpanded: true });

    expect(screen.getByText("하위 작업 1")).toBeInTheDocument();
    expect(screen.queryByText("하위 항목이 없어요")).not.toBeInTheDocument();
  });
});

describe("ProjectCard 모바일 액션시트", () => {
  beforeEach(() => {
    isTabletMock.mockReturnValue(true);
  });

  it("모바일에서는 데스크톱 삭제 버튼을 렌더링하지 않는다", () => {
    renderCard({ data: makeData() });
    expect(screen.queryByLabelText("할 일 삭제")).not.toBeInTheDocument();
  });

  it("펼치기 버튼을 클릭하면 (토글 대신) 액션시트가 열려 하위 항목과 삭제 버튼을 보여준다", async () => {
    const user = setupUser();
    const onToggleExpand = vi.fn();
    const child = makeTodo({ id: "child-1", title: "하위 작업 1" });
    renderCard({
      data: makeData({ childTodos: [child] }),
      onToggleExpand,
    });

    await user.click(screen.getByLabelText("하위 할 일 펼치기"));

    expect(onToggleExpand).not.toHaveBeenCalled();
    expect(screen.getByText("하위 작업 1")).toBeInTheDocument();
    expect(screen.getByText("할 일 삭제")).toBeInTheDocument();
  });

  it("액션시트의 할 일 삭제를 클릭하면 onDelete가 호출된다", async () => {
    const user = setupUser();
    const onDelete = vi.fn();
    renderCard({ data: makeData(), onDelete });

    await user.click(screen.getByLabelText("하위 할 일 펼치기"));
    await user.click(screen.getByText("할 일 삭제"));

    expect(onDelete).toHaveBeenCalledWith("project-1");
  });
});

describe("ProjectCard 검색 하위 흐림", () => {
  const children = [
    makeTodo({ id: "c1", title: "전입 신고", parentId: "project-1" }),
    makeTodo({ id: "c2", title: "짐 싸기", parentId: "project-1" }),
  ];

  it("highlightedChildIds가 있으면 거기에 없는 하위만 흐리게 표시한다", () => {
    renderCard({
      data: makeData({ childTodos: children }),
      isExpanded: true,
      highlightedChildIds: new Set(["c1"]),
    });
    expect(screen.getByText("전입 신고").closest("[data-dimmed]")).toBeNull();
    expect(screen.getByText("짐 싸기").closest("[data-dimmed]")).not.toBeNull();
  });

  it("highlightedChildIds가 없으면 아무것도 흐리지 않는다", () => {
    renderCard({ data: makeData({ childTodos: children }), isExpanded: true });
    expect(screen.getByText("짐 싸기").closest("[data-dimmed]")).toBeNull();
  });
});
