import { render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import type { Todo } from "@tododo/core";
import { ProjectCard } from "../ProjectCard";
import type { ProjectCardData } from "../../../utils/projectUtils";
import { statusColors } from "../../../../theme/statusColors";

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "root-1",
  userId: "u1",
  title: "루트 할 일",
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

const makeData = (overrides: Partial<ProjectCardData> = {}): ProjectCardData => ({
  todo: makeTodo(),
  childTodos: [],
  progress: 0,
  subtaskInfo: { total: 0, statusText: "시작 전" },
  overdueInfo: { isOverdue: false, daysOver: 0 },
  recurringMissedCount: 0,
  ...overrides,
});

const renderCard = (data: ProjectCardData, isExpanded = false) =>
  render(
    <ProjectCard
      data={data}
      isExpanded={isExpanded}
      onToggleExpand={jest.fn()}
      onOpenDetail={jest.fn()}
      onOpenStatusSheet={jest.fn()}
      onEditChild={jest.fn()}
      onAddChild={jest.fn()}
    />,
  );

// 기기 시간대의 로컬 시각으로 고정하고, dueAt은 그 로컬 시각을 toISOString(UTC Z)으로 만든다.
// TZ=America/New_York에서도 같은 결과가 나와야 한다(로컬 변환 검증).
const NOW = () => new Date(2026, 5, 14, 9, 0);
const inDays = (days: number, hours = 0, minutes = 0) =>
  new Date(2026, 5, 14 + days, hours, minutes).toISOString();

describe("ProjectCard 상태·마감 표시", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW());
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("마감이 남았으면 부제에 남은 기간을 보여준다(자정 마감이면 시각 없이)", async () => {
    await renderCard(makeData({ todo: makeTodo({ dueAt: inDays(3) }) }));
    expect(screen.getByText("시작 전 · 마감 D-3")).toBeTruthy();
  });

  it("마감 시각이 있으면 로컬 시각을 함께 보여준다", async () => {
    await renderCard(
      makeData({
        todo: makeTodo({ dueAt: inDays(3, 14, 30) }),
        subtaskInfo: { total: 2, statusText: "진행 중" },
      }),
    );
    expect(screen.getByText("하위 할 일 2개 · 진행 중 · 마감 D-3 · 14:30")).toBeTruthy();
  });

  it("완료했거나 기한이 지났으면 부제에 마감을 붙이지 않는다(초과는 배지로 보여준다)", async () => {
    const { unmount } = await renderCard(
      makeData({
        todo: makeTodo({ status: "done", dueAt: inDays(3) }),
        subtaskInfo: { total: 0, statusText: "완료" },
      }),
    );
    expect(screen.getByText("완료")).toBeTruthy();
    expect(screen.queryByText(/마감/)).toBeNull();
    await unmount();

    await renderCard(
      makeData({
        todo: makeTodo({ dueAt: inDays(-2) }),
        overdueInfo: { isOverdue: true, daysOver: 2 },
      }),
    );
    expect(screen.queryByText(/마감/)).toBeNull();
    expect(screen.getByText("2일 초과")).toBeTruthy();
  });

  it("상태 점은 기한 초과 여부가 아니라 상태 색이고, 라벨에 지금 상태를 읽어 준다", async () => {
    await renderCard(
      makeData({
        todo: makeTodo({ status: "doing", dueAt: inDays(-1) }),
        subtaskInfo: { total: 0, statusText: "진행 중" },
        overdueInfo: { isOverdue: true, daysOver: 1 },
      }),
    );
    const dotButton = screen.getByLabelText("상태 변경, 지금: 진행 중");
    expect(dotButton).toBeTruthy();
    expect(screen.getByTestId("status-dot-root-1")).toBe(dotButton);
    expect(dotButton.children[0]).toHaveStyle({ backgroundColor: statusColors.doing.main });
  });

  it("상태 점의 누르는 영역은 44pt다", async () => {
    await renderCard(makeData());
    expect(screen.getByTestId("status-dot-root-1")).toHaveStyle({ width: 44, height: 44 });
  });

  it("펼치기 버튼은 '프로젝트'가 아니라 '하위 할 일'로 읽는다", async () => {
    const { unmount } = await renderCard(makeData());
    expect(screen.getByLabelText("하위 할 일 펼치기")).toBeTruthy();
    await unmount();

    await renderCard(makeData(), true);
    expect(screen.getByLabelText("하위 할 일 접기")).toBeTruthy();
  });
});
