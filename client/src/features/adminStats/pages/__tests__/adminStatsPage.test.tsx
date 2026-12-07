import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import AdminStatsPage from "../adminStatsPage";

const m = vi.hoisted(() => ({
  useIsOperator: vi.fn(),
  useAdminStats: vi.fn(),
}));

vi.mock("@/features/feedback/hooks", () => ({ useIsOperator: m.useIsOperator }));
vi.mock("../../hooks", () => ({ useAdminStats: m.useAdminStats }));

const snap = (date: string, d7: number, signups: number): AdminStatsSnapshot => ({
  version: 1,
  date,
  signups: { total: signups, google: signups - 1, apple: 1 },
  active: { d1: 3, d7, d30: 20 },
  returning: { cohortSize: 4, returned: 2 },
  users: { total: 100 },
  billing: {
    trialStarted: { web: 1, apple: 0, google: 0 },
    trialing: { web: 1, apple: 1, google: 0 },
    activePaid: { paddle: 2, apple: 1, google: 0 },
    cancelScheduled: 0,
  },
  todos: { created: 55 },
  meta: { generatedAt: "2026-12-29T00:00:00.000Z", durationMs: 10 },
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/admin/stats"]}>
      <Routes>
        <Route path="/admin/stats" element={<AdminStatsPage />} />
        <Route path="/today" element={<div>오늘 화면</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe("AdminStatsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.useIsOperator.mockReturnValue({ isOperator: true, isLoading: false });
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5), snap("2026-12-27", 9, 2)],
      isError: false,
      isPending: false,
    });
  });

  it("비운영자는 /today로 이동한다", () => {
    m.useIsOperator.mockReturnValue({ isOperator: false, isLoading: false });
    renderPage();
    expect(screen.getByText("오늘 화면")).toBeTruthy();
  });

  it("요약 카드에 최신 값과 직전 대비 증감을 보여 주고 빠진 날은 스냅샷 없음으로 표시한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5), snap("2026-12-26", 9, 2)],
      isError: false,
      isPending: false,
    });
    renderPage();
    const card = screen.getAllByText("7일 활성")[0].closest("div")!;
    expect(within(card).getByText("12")).toBeTruthy();
    expect(within(card).getByText("▲ 3")).toBeTruthy();
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBe(1 + 3); // 머리 + 12-28, 12-27, 12-26
    const missing = rows.find((r) => r.textContent?.includes("12-27"))!;
    expect(within(missing).getByText("스냅샷 없음")).toBeTruthy();
  });

  it("주를 누르면 90일로 조회한다", () => {
    renderPage();
    expect(m.useAdminStats).toHaveBeenLastCalledWith(true, 30);
    fireEvent.click(screen.getByRole("button", { name: "주" }));
    expect(m.useAdminStats).toHaveBeenLastCalledWith(true, 90);
  });

  it("조회 오류를 안내한다", () => {
    m.useAdminStats.mockReturnValue({ data: undefined, isError: true, isPending: false });
    renderPage();
    expect(screen.getByRole("alert").textContent).toBe("통계를 불러오지 못했어요. 잠시 후 새로고침해 주세요.");
  });

  it("빈 목록이면 안내한다", () => {
    m.useAdminStats.mockReturnValue({ data: [], isError: false, isPending: false });
    renderPage();
    expect(screen.getByText("아직 쌓인 통계가 없어요")).toBeTruthy();
  });
});
