import { render, screen, fireEvent, act, within } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { StyleSheet } from "react-native";
import type { Todo } from "@tododo/core";
import { TodayTodoItem } from "../TodayTodoItem";
import { colors } from "../../../../theme/colors";
import { statusColors } from "../../../../theme/statusColors";
import { urgencyColors } from "../../../../theme/urgencyColors";

let mockIsLargeText = false;
jest.mock("../../../../hooks/useIsLargeText", () => ({
  useIsLargeText: () => mockIsLargeText,
}));

const baseTodo: Todo = {
  id: "t1",
  userId: "u1",
  title: "테스트 할 일",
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

describe("TodayTodoItem", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // @testing-library/react-native@14의 render()는 async 함수다 — 반드시 await하고
  // it 콜백도 async여야 한다(await 없이 부르면 screen이 렌더 결과를 못 받은 상태).
  it("제목을 렌더링한다", async () => {
    await render(
      <TodayTodoItem todo={baseTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByText("테스트 할 일")).toBeTruthy();
  });

  it("완료한 할 일의 원은 목록·캘린더와 같은 완료 색(보라)이다", async () => {
    await render(
      <TodayTodoItem
        todo={{ ...baseTodo, status: "done", doneAt: "2026-06-15T03:00:00.000Z" }}
        selectedDate="2026-06-15"
        onToggleDone={jest.fn()}
        onPress={jest.fn()}
      />,
    );
    const style = StyleSheet.flatten(screen.getByRole("checkbox").props.style);
    expect(style.backgroundColor).toBe(statusColors.done.main);
  });

  it("체크박스를 누르면 onToggleDone이 호출된다", async () => {
    const onToggleDone = jest.fn();
    await render(
      <TodayTodoItem todo={baseTodo} selectedDate="2026-06-15" onToggleDone={onToggleDone} onPress={jest.fn()} />,
    );
    fireEvent.press(screen.getByRole("checkbox"));
    expect(onToggleDone).toHaveBeenCalledWith(baseTodo);
  });

  it("본문(제목 영역)을 누르면 onPress가 호출된다", async () => {
    const onPress = jest.fn();
    await render(
      <TodayTodoItem todo={baseTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={onPress} />,
    );
    fireEvent.press(screen.getByText("테스트 할 일"));
    expect(onPress).toHaveBeenCalledWith(baseTodo);
  });

  it("마감이 지났으면(danger) 초과 배지를 보여준다", async () => {
    const overdue = { ...baseTodo, dueAt: new Date(2026, 5, 10, 9).toISOString() };
    await render(
      <TodayTodoItem todo={overdue} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByText("5일 초과")).toBeTruthy();
  });

  it("기간(startAt~dueAt) 항목이면 진행 일차 배지를 보여준다", async () => {
    const periodTodo = {
      ...baseTodo,
      startAt: new Date(2026, 5, 14, 9).toISOString(),
      dueAt: new Date(2026, 5, 16, 9).toISOString(),
    };
    await render(
      <TodayTodoItem todo={periodTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByText("2/3일차")).toBeTruthy();
  });

  it("완료된 항목은 체크박스가 checked 상태다", async () => {
    const done = { ...baseTodo, status: "done" as const, doneAt: "2026-06-15T00:00:00.000Z" };
    await render(
      <TodayTodoItem todo={done} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByRole("checkbox").props.accessibilityState.checked).toBe(true);
  });

  it("마감 당일·지남(danger)은 체크박스 링과 배지를 위험 색으로 표시한다", async () => {
    const dueToday = { ...baseTodo, dueAt: new Date(2026, 5, 15, 18).toISOString() };
    await render(
      <TodayTodoItem todo={dueToday} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByRole("checkbox")).toHaveStyle({ borderColor: colors.border.danger });
    expect(screen.getByTestId("due-badge-t1")).toHaveStyle({ backgroundColor: colors.danger.background });
  });

  it("마감 임박(soon)은 체크박스 링과 배지를 주황 계열로 표시한다", async () => {
    const dueSoon = { ...baseTodo, dueAt: new Date(2026, 5, 17, 18).toISOString() };
    await render(
      <TodayTodoItem todo={dueSoon} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByRole("checkbox")).toHaveStyle({ borderColor: urgencyColors.soon.main });
    expect(screen.getByText("D-2 · 18:00")).toBeTruthy();
    expect(screen.getByTestId("due-badge-t1")).toHaveStyle({ backgroundColor: urgencyColors.soon.background });
  });

  it("설명이 있으면 제목 아래에 보여준다", async () => {
    const withDesc = { ...baseTodo, description: "회의록 정리" };
    await render(
      <TodayTodoItem todo={withDesc} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByText("회의록 정리")).toBeTruthy();
  });

  it("반복 할 일이면 아이콘만 있는 반복 배지를 보여준다", async () => {
    const recurring = { ...baseTodo, recurrenceId: "r1" };
    await render(
      <TodayTodoItem todo={recurring} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByLabelText("반복 할 일")).toBeTruthy();
    expect(screen.queryByText("반복")).toBeNull();
  });

  it("카드 대신 구분선 행으로 그리고, 마지막 행은 구분선을 숨긴다", async () => {
    await render(
      <TodayTodoItem todo={baseTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
    );
    expect(screen.getByTestId("today-item-t1")).toHaveStyle({ borderBottomWidth: 1 });
    expect(screen.getByTestId("today-item-t1")).not.toHaveStyle({ borderLeftWidth: 4 });

    await render(
      <TodayTodoItem todo={baseTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} isLast />,
    );
    expect(screen.getByTestId("today-item-t1")).toHaveStyle({ borderBottomWidth: 0 });
  });

  describe("마감 시각·남은 시간 표시", () => {
    const render1 = (dueAt: string) =>
      render(
        <TodayTodoItem todo={{ ...baseTodo, dueAt }} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
      );

    it("오늘 마감이면 남은 시간을 보여 준다", async () => {
      await render1(new Date(2026, 5, 15, 18).toISOString());
      expect(screen.getByText("6시간 남음")).toBeTruthy();
    });

    it("4일 이상 남으면 24시간제 시각만 보여 준다", async () => {
      await render1(new Date(2026, 5, 21, 9, 5).toISOString());
      expect(screen.getByText("09:05")).toBeTruthy();
    });

    it("화면을 켜 둔 채 마감 시각이 지나면 남음이 지남으로 바뀐다", async () => {
      await render1(new Date(2026, 5, 15, 12, 0, 30).toISOString());
      expect(screen.getByText("1분 남음")).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(60_000);
      });
      expect(screen.getByText("1분 지남")).toBeTruthy();
    });
  });

  it("trailingLabel이 있으면 라벨을 보여주고 빨간 초과 배지는 숨긴다", async () => {
    const overdue = { ...baseTodo, dueAt: new Date(2026, 5, 13, 9).toISOString() };
    await render(
      <TodayTodoItem
        todo={overdue}
        selectedDate="2026-06-15"
        onToggleDone={jest.fn()}
        onPress={jest.fn()}
        trailingLabel="2일 전"
      />,
    );
    expect(screen.getByText("2일 전")).toBeTruthy();
    expect(screen.queryByTestId("due-badge-t1")).toBeNull();
  });

  describe("큰 글자(Dynamic Type)", () => {
    afterEach(() => {
      mockIsLargeText = false;
    });

    const longTodo = { ...baseTodo, title: "아주 긴 제목이 들어간 할 일", dueAt: new Date(2026, 5, 13, 9).toISOString() };

    it("기본 글자 크기에서는 제목을 한 줄로 자르고 오른쪽 라벨을 같은 줄에 둔다", async () => {
      await render(
        <TodayTodoItem todo={longTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} trailingLabel="2일 전" />,
      );
      expect(screen.getByText("아주 긴 제목이 들어간 할 일").props.numberOfLines).toBe(1);
      expect(screen.queryByTestId("today-item-t1-stacked-meta")).toBeNull();
    });

    it("큰 글자에서는 제목을 여러 줄로 보여 주고 오른쪽 라벨을 제목 아래로 내린다", async () => {
      mockIsLargeText = true;
      await render(
        <TodayTodoItem todo={longTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} trailingLabel="2일 전" />,
      );
      expect(screen.getByText("아주 긴 제목이 들어간 할 일").props.numberOfLines).toBe(3);
      const meta = screen.getByTestId("today-item-t1-stacked-meta");
      expect(within(meta).getByText("2일 전")).toBeTruthy();
    });

    it("큰 글자에서도 마감 배지는 그대로 보인다", async () => {
      mockIsLargeText = true;
      await render(
        <TodayTodoItem todo={longTodo} selectedDate="2026-06-15" onToggleDone={jest.fn()} onPress={jest.fn()} />,
      );
      const meta = screen.getByTestId("today-item-t1-stacked-meta");
      expect(within(meta).getByTestId("due-badge-t1")).toBeTruthy();
    });
  });
});
