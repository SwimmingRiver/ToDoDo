import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import InsightsSummaryCards from "../insightsSummaryCards";

describe("InsightsSummaryCards", () => {
  it("선택 기간 완료율·기한 준수율·반복/일반 완료율을 퍼센트와 completed/total로 렌더링한다", () => {
    render(
      <InsightsSummaryCards
        periodLabel="이번 달"
        completionRate={{ completed: 3, total: 4, rate: 0.75 }}
        dueAdherence={{ completed: 8, total: 10, rate: 0.8 }}
        recurringVsOneOff={{
          recurring: { completed: 5, total: 5, rate: 1 },
          oneOff: { completed: 3, total: 5, rate: 0.6 },
        }}
      />,
    );

    expect(screen.getByText("이번 달 완료율")).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("3 / 4")).toBeInTheDocument();
    expect(screen.getByText("이번 달 기한 준수율")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("이번 달 반복 할 일 완료율")).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText("이번 달 일반 할 일 완료율")).toBeInTheDocument();
    expect(screen.queryByText(/최근 7일/)).not.toBeInTheDocument();
  });

  it("분모가 0인 항목은 0% 대신 —로 보이고, 화면낭독기에는 기록 없음으로 읽힌다", () => {
    render(
      <InsightsSummaryCards
        periodLabel="이번 달"
        completionRate={{ completed: 1, total: 1, rate: 1 }}
        dueAdherence={{ completed: 0, total: 0, rate: 0 }}
        recurringVsOneOff={{
          recurring: { completed: 0, total: 0, rate: 0 },
          oneOff: { completed: 1, total: 1, rate: 1 },
        }}
      />,
    );

    expect(screen.queryByText("0%")).not.toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.getAllByText("기록 없음")).toHaveLength(2);
    expect(screen.getAllByText("100%")).toHaveLength(2);
  });
});
