import { render, screen } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { LARGE_TEXT_ROW_MIN_HEIGHT } from "../components/WeekDayRow";
import { WeekRowsView } from "../components/WeekRowsView";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }),
}));

const renderRows = () =>
  render(
    <WeekRowsView
      weekStartKey="2026-11-22"
      itemsByDate={{}}
      todayKey="2026-11-28"
      selectedDate={null}
      onPressDate={jest.fn()}
      onSwipeWeek={jest.fn()}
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
});
