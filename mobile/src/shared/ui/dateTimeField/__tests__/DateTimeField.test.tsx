import { render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest } from "@jest/globals";
import { DateTimeField } from "../DateTimeField";

describe("DateTimeField", () => {
  const value = new Date(2026, 11, 6, 0, 0).toISOString();

  it("시각을 정했으면 날짜와 시각을 함께 보여준다", async () => {
    await render(<DateTimeField label="시작일시" value={value} onChange={jest.fn()} />);

    expect(screen.getByText("2026.12.06 00:00")).toBeTruthy();
  });

  it("timeUnset이면 시각 대신 '시각 선택'을 보여주고 읽기 문구에도 알린다", async () => {
    await render(<DateTimeField label="시작일시" value={value} onChange={jest.fn()} timeUnset />);

    expect(screen.getByText("2026.12.06")).toBeTruthy();
    expect(screen.getByText("· 시각 선택")).toBeTruthy();
    expect(screen.queryByText("2026.12.06 00:00")).toBeNull();
    expect(screen.getByLabelText("시작일시, 2026년 12월 6일, 시각 선택 안 함")).toBeTruthy();
  });

  it("hint를 주면 칸 아래에 보여준다", async () => {
    await render(
      <DateTimeField label="시작일시" value={value} onChange={jest.fn()} hint="반복하려면 시작 시각을 정해 주세요" />,
    );

    expect(screen.getByText("반복하려면 시작 시각을 정해 주세요")).toBeTruthy();
  });
});
