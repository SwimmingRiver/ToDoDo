import { PanResponder, type PanResponderGestureState } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { LARGE_TEXT_ROW_MIN_HEIGHT } from "../components/WeekDayRow";
import { WeekRowsView } from "../components/WeekRowsView";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

const onSwipeWeek = jest.fn();

const renderRows = () =>
  render(
    <WeekRowsView
      weekStartKey="2026-11-22"
      itemsByDate={{}}
      todayKey="2026-11-28"
      selectedDate={null}
      onPressDate={jest.fn()}
      onSwipeWeek={onSwipeWeek}
    />,
  );

describe("WeekRowsView 큰 글자", () => {
  beforeEach(() => {
    mockFontScale = 1;
  });

  it("보통 크기에서는 스크롤 없이 7줄이 높이를 나눠 쓴다", async () => {
    await renderRows();
    expect(screen.queryByTestId("week-rows-scroll")).toBeNull();
    expect(screen.getByTestId("week-row-2026-11-22")).not.toHaveStyle({ minHeight: LARGE_TEXT_ROW_MIN_HEIGHT });
  });

  it("큰 글자에서는 줄이 최소 높이를 지키고 넘치면 스크롤된다", async () => {
    mockFontScale = 3.571;
    await renderRows();
    expect(screen.getByTestId("week-rows-scroll")).toBeTruthy();
    expect(screen.getByTestId("week-row-2026-11-28")).toHaveStyle({ minHeight: LARGE_TEXT_ROW_MIN_HEIGHT });
  });

  describe("좌우로 밀기", () => {
    const move = (dx: number, dy: number) => ({ dx, dy }) as PanResponderGestureState;
    const event = {} as never;
    const handlersAt = async (scale: number) => {
      mockFontScale = scale;
      const create = jest.spyOn(PanResponder, "create");
      await renderRows();
      const handlers = create.mock.calls[0][0];
      create.mockRestore();
      return handlers;
    };

    it("큰 글자에서는 일찍 가로채고, 미는 동안 스크롤을 멈췄다가 놓으면 되돌린다", async () => {
      onSwipeWeek.mockClear();
      const handlers = await handlersAt(3.571);
      expect(handlers.onMoveShouldSetPanResponder?.(event, move(-12, 3))).toBe(true);
      expect(handlers.onMoveShouldSetPanResponder?.(event, move(3, 30))).toBe(false);

      await act(async () => handlers.onPanResponderGrant?.(event, move(-12, 3)));
      expect(screen.getByTestId("week-rows-scroll").props.scrollEnabled).toBe(false);
      await act(async () => handlers.onPanResponderRelease?.(event, move(-70, 10)));
      expect(onSwipeWeek).toHaveBeenCalledWith(1);
      expect(screen.getByTestId("week-rows-scroll").props.scrollEnabled).toBe(true);
    });

    it("보통 크기에서는 전처럼 50pt를 넘어야 가로챈다", async () => {
      const handlers = await handlersAt(1);
      expect(handlers.onMoveShouldSetPanResponder?.(event, move(-12, 3))).toBe(false);
      expect(handlers.onMoveShouldSetPanResponder?.(event, move(-60, 3))).toBe(true);
    });
  });
});
