import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

// FullWindowOverlay는 iOS 네이티브 뷰다. 어디에 그렸는지만 구분되면 된다.
jest.mock("react-native-screens", () => {
  const { View } = require("react-native");
  return {
    FullWindowOverlay: ({ children }: { children: React.ReactNode }) => (
      <View testID="full-window-overlay">{children}</View>
    ),
  };
});

const mockOpenTodoDetail = jest.fn();
jest.mock("../../navigation/navigationRef", () => ({
  openTodoDetail: (id: string) => mockOpenTodoDetail(id),
}));

import { ReminderBannerProvider, useReminderBanner } from "../components/ReminderBanner";

const Trigger = ({ todoId }: { todoId?: string }) => {
  const { show } = useReminderBanner();
  useEffect(() => {
    show("제목", "내용", todoId);
  }, [show, todoId]);
  return null;
};

describe("ReminderBanner", () => {
  beforeEach(() => {
    mockOpenTodoDetail.mockClear();
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(false);
  });

  it("할 일 추가 시트에 가리지 않게 창 맨 위에 그리고, VoiceOver 중에는 초점을 뺏지 않게 일반 뷰로 둔다", async () => {
    const ui = (
      <ReminderBannerProvider>
        <Trigger />
      </ReminderBannerProvider>
    );
    const first = await render(ui);
    expect(within(screen.getByTestId("full-window-overlay")).getByRole("alert")).toBeTruthy();
    await first.unmount();

    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    await render(ui);
    expect(screen.queryByTestId("full-window-overlay")).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("tapping the banner dismisses it and opens the todo detail", async () => {
    await render(
      <ReminderBannerProvider>
        <Trigger todoId="t1" />
      </ReminderBannerProvider>,
    );
    const banner = screen.getByRole("alert");
    await act(async () => {
      fireEvent.press(banner);
    });
    expect(mockOpenTodoDetail).toHaveBeenCalledWith("t1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tapping a banner without todoId only dismisses", async () => {
    await render(
      <ReminderBannerProvider>
        <Trigger />
      </ReminderBannerProvider>,
    );
    await act(async () => {
      fireEvent.press(screen.getByRole("alert"));
    });
    expect(mockOpenTodoDetail).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
