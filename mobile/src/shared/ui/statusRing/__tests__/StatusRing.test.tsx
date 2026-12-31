import { fireEvent, render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest } from "@jest/globals";
import type { Todo } from "@tododo/core";
import { colors } from "../../../../theme/colors";
import { statusColors } from "../../../../theme/statusColors";
import { StatusRing } from "../StatusRing";

const todo = { id: "a", title: "장보기", status: "doing" } as Todo;
const setup = async (overrides: Partial<Todo> = {}, overdue = false) => {
  const onToggleDone = jest.fn();
  const onOpenStatusSheet = jest.fn();
  await render(
    <StatusRing
      todo={{ ...todo, ...overrides }}
      overdue={overdue}
      onToggleDone={onToggleDone}
      onOpenStatusSheet={onOpenStatusSheet}
    />,
  );
  return { ring: screen.getByTestId("status-ring-a"), onToggleDone, onOpenStatusSheet };
};

describe("StatusRing", () => {
  it("짧게 누르면 완료를 바꾸고, 길게 누르면 상태 시트를 연다", async () => {
    const { ring, onToggleDone, onOpenStatusSheet } = await setup();
    await fireEvent.press(ring);
    expect(onToggleDone).toHaveBeenCalledTimes(1);
    expect(onOpenStatusSheet).not.toHaveBeenCalled();
    await fireEvent(ring, "longPress");
    expect(onOpenStatusSheet).toHaveBeenCalledTimes(1);
    expect(onToggleDone).toHaveBeenCalledTimes(1);
  });

  it("VoiceOver에는 체크 여부와 상태를 읽어 주고, 상태 변경을 동작으로 제공한다", async () => {
    const { ring, onOpenStatusSheet } = await setup();
    expect(screen.getByRole("checkbox", { name: "장보기 완료 처리" })).toBe(ring);
    expect(ring.props.accessibilityState).toEqual({ checked: false });
    expect(ring.props.accessibilityValue).toEqual({ text: "진행 중" });
    expect(ring.props.accessibilityActions).toEqual([{ name: "changeStatus", label: "상태 변경" }]);
    await fireEvent(ring, "accessibilityAction", { nativeEvent: { actionName: "changeStatus" } });
    expect(onOpenStatusSheet).toHaveBeenCalledTimes(1);
  });

  it("누르는 영역은 44pt이고, 완료는 보라로 채우고, 기한이 지나면 테두리가 빨갛다", async () => {
    const { ring } = await setup({ status: "done" });
    expect(ring).toHaveStyle({ width: 44, height: 44 });
    expect(ring.children[0]).toHaveStyle({ backgroundColor: statusColors.done.main });
    await screen.unmount();
    const late = await setup({ status: "todo" }, true);
    expect(late.ring.children[0]).toHaveStyle({ borderColor: colors.danger.main });
  });
});
