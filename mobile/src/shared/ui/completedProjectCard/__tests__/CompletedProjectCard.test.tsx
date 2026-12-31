import { render, screen } from "@testing-library/react-native";
import { describe, it, expect } from "@jest/globals";
import type { CompletedCard, Todo } from "@tododo/core";
import { CompletedProjectCard } from "../CompletedProjectCard";

const root: Todo = {
  id: "t1",
  userId: "u1",
  title: "장보기",
  status: "done",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: new Date(2026, 11, 4, 0, 30).toISOString(),
  parentId: null,
  order: 0,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};

describe("CompletedProjectCard", () => {
  it("완료 날짜를 웹과 같은 '12월 4일 완료'로 보여 주고 읽어 준다", async () => {
    const card = {
      kind: "project",
      key: "t1",
      root,
      children: [],
      completedAt: root.doneAt,
      matchedChildIds: new Set(),
    } as unknown as CompletedCard<Todo>;
    await render(<CompletedProjectCard card={card} />);
    expect(screen.getByText("12월 4일 완료")).toBeTruthy();
    expect(screen.getByLabelText("장보기, 12월 4일 완료")).toBeTruthy();
  });
});
