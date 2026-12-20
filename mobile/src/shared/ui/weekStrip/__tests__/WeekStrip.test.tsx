import { render, screen, fireEvent } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { StyleSheet } from "react-native";
import { WeekStrip, WEEK_STRIP_MAX_FONT_SCALE } from "../WeekStrip";
import { MIN_TOUCH_TARGET } from "../../../../theme/spacing";
import { colors } from "../../../../theme/colors";

describe("WeekStrip", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 15, 12, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const defaultProps = {
    selectedDate: "2026-06-15",
    windowStart: "2026-06-15",
    markers: {},
    onSelectDate: jest.fn(),
    onShiftLeft: jest.fn(),
    onShiftRight: jest.fn(),
    onGoToToday: jest.fn(),
  };

  // @testing-library/react-native@14의 render()는 async 함수다 — 반드시 await하고
  // it 콜백도 async여야 한다.
  it("windowStart부터 7일의 날짜를 렌더링한다", async () => {
    await render(<WeekStrip {...defaultProps} />);
    expect(screen.getByText("15")).toBeTruthy();
    expect(screen.getByText("21")).toBeTruthy();
  });

  it("날짜를 누르면 onSelectDate가 호출된다", async () => {
    const onSelectDate = jest.fn();
    await render(<WeekStrip {...defaultProps} onSelectDate={onSelectDate} />);
    fireEvent.press(screen.getByText("16"));
    expect(onSelectDate).toHaveBeenCalledWith("2026-06-16");
  });

  it("왼쪽/오른쪽 화살표를 누르면 각각의 콜백이 호출된다", async () => {
    const onShiftLeft = jest.fn();
    const onShiftRight = jest.fn();
    await render(<WeekStrip {...defaultProps} onShiftLeft={onShiftLeft} onShiftRight={onShiftRight} />);
    await fireEvent.press(screen.getByLabelText("이전 날짜"));
    await fireEvent.press(screen.getByLabelText("다음 날짜"));
    expect(onShiftLeft).toHaveBeenCalledTimes(1);
    expect(onShiftRight).toHaveBeenCalledTimes(1);
  });

  it("오늘이 선택되면 날짜 숫자가 선택 배경과 같은 색이 되지 않는다", async () => {
    await render(<WeekStrip {...defaultProps} />);
    expect(screen.getByText("15")).toHaveStyle({ color: colors.background.primary });
  });

  it("오늘이 선택되지 않았으면 날짜 숫자를 브랜드 색으로 강조한다", async () => {
    await render(<WeekStrip {...defaultProps} selectedDate="2026-06-16" />);
    expect(screen.getByText("15")).toHaveStyle({ color: colors.brand.strong });
  });

  it("오늘이 스트립 안에 있으면 '오늘' 칩을 보여주지 않는다", async () => {
    await render(<WeekStrip {...defaultProps} />);
    expect(screen.queryByLabelText("오늘로 이동")).toBeNull();
  });

  it("오늘이 스트립 밖이면 '오늘' 칩을 보여주고 누르면 onGoToToday가 호출된다", async () => {
    const onGoToToday = jest.fn();
    await render(
      <WeekStrip {...defaultProps} windowStart="2026-07-01" selectedDate="2026-07-01" onGoToToday={onGoToToday} />,
    );
    fireEvent.press(screen.getByLabelText("오늘로 이동"));
    expect(onGoToToday).toHaveBeenCalledTimes(1);
  });

  it("날짜 칸은 고정 폭이 아니라 화살표 사이 폭을 고르게 나눠 갖는다(상한 있음)", async () => {
    await render(<WeekStrip {...defaultProps} />);
    const style = StyleSheet.flatten(screen.getByLabelText("6월 16일 화요일").props.style);
    expect(style.flex).toBe(1);
    expect(style.width).toBeUndefined();
    expect(style.maxWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });

  it("날짜 칸은 폭이 정해져 있어서 큰 글자에서도 글자 확대 상한을 둔다(숫자끼리 붙지 않게)", async () => {
    await render(<WeekStrip {...defaultProps} />);
    const dateNumber = screen.getByText("16");
    const weekday = screen.getByText("월");
    expect(dateNumber.props.maxFontSizeMultiplier).toBe(WEEK_STRIP_MAX_FONT_SCALE);
    expect(weekday.props.maxFontSizeMultiplier).toBe(WEEK_STRIP_MAX_FONT_SCALE);
    expect(WEEK_STRIP_MAX_FONT_SCALE).toBeLessThanOrEqual(1.6);
  });
});
