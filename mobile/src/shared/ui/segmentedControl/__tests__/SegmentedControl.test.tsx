import { fireEvent, render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest } from "@jest/globals";
import { StyleSheet } from "react-native";
import { SegmentedControl } from "../SegmentedControl";

const OPTIONS = [
  { value: "month", label: "월간" },
  { value: "week", label: "주간" },
] as const;

describe("SegmentedControl", () => {
  it("고른 칸만 선택 상태로 알리고, 다른 칸을 누르면 그 값을 넘긴다", async () => {
    const onChange = jest.fn();
    await render(<SegmentedControl options={OPTIONS} value="month" onChange={onChange} />);
    expect(screen.getByRole("tab", { name: "월간" }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByRole("tab", { name: "주간" }).props.accessibilityState).toEqual({ selected: false });
    await fireEvent.press(screen.getByText("주간"));
    expect(onChange).toHaveBeenCalledWith("week");
  });

  it("보이는 높이와 hitSlop을 더해 44pt 이상 눌린다", async () => {
    await render(<SegmentedControl options={OPTIONS} value="month" onChange={() => {}} testIDPrefix="view" />);
    const tab = screen.getByTestId("view-week");
    const { minHeight } = StyleSheet.flatten(tab.props.style) as { minHeight: number };
    const { top, bottom } = tab.props.hitSlop as { top: number; bottom: number };
    expect(minHeight + top + bottom).toBeGreaterThanOrEqual(44);
  });
});
