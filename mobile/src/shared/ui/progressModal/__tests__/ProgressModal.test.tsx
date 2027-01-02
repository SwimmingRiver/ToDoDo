import { render, screen } from "@testing-library/react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const mockUseKeepAwake = jest.fn();
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => mockUseKeepAwake() }));

import { ProgressModal } from "../ProgressModal";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ProgressModal", () => {
  it("제목·진행 상황·안내를 보여 주고, 떠 있는 동안 화면이 꺼지지 않게 한다", async () => {
    await render(<ProgressModal visible title="정리 중…" detail="20개 중 10개" notice="기다려 주세요." />);
    expect(screen.getByText("정리 중…")).toBeTruthy();
    expect(screen.getByText("20개 중 10개")).toBeTruthy();
    expect(screen.getByText("기다려 주세요.")).toBeTruthy();
    expect(mockUseKeepAwake).toHaveBeenCalled();
  });

  it("닫혀 있으면 아무것도 보이지 않고 화면 꺼짐도 막지 않는다", async () => {
    await render(<ProgressModal visible={false} title="정리 중…" notice="기다려 주세요." />);
    expect(screen.queryByText("정리 중…")).toBeNull();
    expect(mockUseKeepAwake).not.toHaveBeenCalled();
  });
});
