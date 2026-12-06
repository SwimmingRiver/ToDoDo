import { render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest } from "@jest/globals";
import type { Todo } from "@tododo/core";
import { ChildTodoCard } from "../ChildTodoCard";

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "child-1",
  userId: "u1",
  title: "하위 할 일",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: "root-1",
  order: 0,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
  ...overrides,
});

const renderCard = (todo: Todo) =>
  render(<ChildTodoCard todo={todo} onOpenStatusSheet={jest.fn()} onEdit={jest.fn()} />);

describe("ChildTodoCard 접근성", () => {
  it("상태 점 라벨에 지금 상태를 읽어 준다", async () => {
    await renderCard(makeTodo({ status: "doing" }));
    expect(screen.getByLabelText("상태 변경, 지금: 진행 중")).toBeTruthy();
  });

  it("완료한 하위 할 일은 제목에 취소선을 긋는다(색만으로 구분하지 않음)", async () => {
    const { unmount } = await renderCard(makeTodo({ title: "끝낸 일", status: "done" }));
    expect(screen.getByText("끝낸 일")).toHaveStyle({ textDecorationLine: "line-through" });
    await unmount();

    await renderCard(makeTodo({ title: "남은 일", status: "doing" }));
    expect(screen.getByText("남은 일")).not.toHaveStyle({ textDecorationLine: "line-through" });
  });

  it("우선순위가 높으면 색 말고도 '우선순위 높음' 표식을 보여준다", async () => {
    const { unmount } = await renderCard(makeTodo({ priority: "high" }));
    expect(screen.getByLabelText("우선순위 높음")).toBeTruthy();
    await unmount();

    await renderCard(makeTodo({ priority: "medium" }));
    expect(screen.queryByLabelText("우선순위 높음")).toBeNull();
  });
});
