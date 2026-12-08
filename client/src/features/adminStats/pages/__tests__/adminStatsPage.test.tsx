import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import AdminStatsPage from "../adminStatsPage";

const m = vi.hoisted(() => ({
  useIsOperator: vi.fn(),
  useAdminStats: vi.fn(),
}));

vi.mock("@/features/feedback/hooks", () => ({
  useIsOperator: m.useIsOperator,
}));
vi.mock("../../hooks", async () => ({
  useAdminStats: m.useAdminStats,
  useKstYesterday: (
    await vi.importActual<typeof import("../../hooks/useKstYesterday")>(
      "../../hooks/useKstYesterday",
    )
  ).useKstYesterday,
}));

const snap = (
  date: string,
  d7: number,
  signups: number,
): AdminStatsSnapshot => ({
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
    // "지금" = 2026-12-29 03:00 KST → KST 어제는 12-28. Date만 고정(testing-library 타이머 보존).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T18:00:00Z"));
    m.useIsOperator.mockReturnValue({ isOperator: true, isLoading: false });
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5), snap("2026-12-27", 9, 2)],
      isError: false,
      isPending: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("비운영자는 /today로 이동한다", () => {
    m.useIsOperator.mockReturnValue({ isOperator: false, isLoading: false });
    renderPage();
    expect(screen.getByText("오늘 화면")).toBeTruthy();
  });

  it("요약 카드에 최신 값과 직전 대비 증감을 보여 주고 빠진 날은 스냅샷 없음으로 표시한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [
        snap("2026-12-28", 12, 5),
        snap("2026-12-27", 9, 2),
        snap("2026-12-25", 9, 2),
      ],
      isError: false,
      isPending: false,
    });
    renderPage();
    const card = screen.getByRole("group", { name: "7일 활성" });
    expect(within(card).getByText("12")).toBeTruthy();
    expect(within(card).getByText("▲ 3")).toBeTruthy();
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBe(1 + 4); // 머리 + 12-28, 12-27, 12-26, 12-25
    const missing = rows.find((r) => r.textContent?.includes("12-26"))!;
    expect(within(missing).getByText("스냅샷 없음")).toBeTruthy();
  });

  it("단위별로 구간 첫 날부터 조회한다(어제 12-28 기준)", () => {
    renderPage();
    // 일: 12-28 − 29일 = 11-29
    expect(m.useAdminStats).toHaveBeenLastCalledWith(true, "2026-11-29");
    fireEvent.click(screen.getByRole("button", { name: "주" }));
    // 주: 12-28 − 89일 = 09-30(수) → 그 주 월요일 09-28
    expect(m.useAdminStats).toHaveBeenLastCalledWith(true, "2026-09-28");
  });

  it("조회 오류를 안내한다", () => {
    m.useAdminStats.mockReturnValue({
      data: undefined,
      isError: true,
      isPending: false,
    });
    renderPage();
    expect(screen.getByRole("alert").textContent).toBe(
      "통계를 불러오지 못했어요. 잠시 후 새로고침해 주세요.",
    );
  });

  it("빈 목록이면 안내한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [],
      isError: false,
      isPending: false,
    });
    renderPage();
    expect(screen.getByText("아직 쌓인 통계가 없어요")).toBeTruthy();
  });

  it("월을 누르면 365일 전이 속한 달 1일부터 조회한다", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    // 12-28 − 364일 = 2025-12-29 → 2025-12-01
    expect(m.useAdminStats).toHaveBeenLastCalledWith(true, "2025-12-01");
    expect(
      screen.getByRole("button", { name: "월" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("주 보기: 전부 없는 묶음은 스냅샷 없음, 일부 빠진 묶음은 N일 빠짐을 보여 준다", () => {
    m.useAdminStats.mockReturnValue({
      data: [
        snap("2026-12-28", 12, 5),
        snap("2026-12-22", 9, 2),
        snap("2026-12-07", 4, 1),
      ],
      isError: false,
      isPending: false,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "주" }));
    const nullRow = screen.getByRole("row", { name: /12-14 주/ });
    expect(within(nullRow).getByText("스냅샷 없음")).toBeTruthy();
    const partial = screen.getByRole("row", { name: /12-21 주/ });
    expect(within(partial).getByText("6일 빠짐")).toBeTruthy();
    expect(
      within(screen.getByRole("row", { name: /12-28 주/ })).queryByText(
        /일 빠짐/,
      ),
    ).toBeNull();
  });

  it("월 보기: 가장 오래된 달이 일부만 있어도 데이터 시작 전 날은 만들지 않는다", () => {
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5), snap("2026-11-20", 9, 2)],
      isError: false,
      isPending: false,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "월" }));
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(1 + 2); // 2026-12, 2026-11
    // 11월은 20~30일만 대상(스냅샷 이전은 제외)
    const nov = screen.getByRole("row", { name: /2026-11/ });
    expect(within(nov).getByText("10일 빠짐")).toBeTruthy();
  });

  it("재방문은 코호트가 0이면 —로 표시한다", () => {
    const s = snap("2026-12-28", 12, 5);
    s.returning = { cohortSize: 0, returned: 0 };
    m.useAdminStats.mockReturnValue({
      data: [s],
      isError: false,
      isPending: false,
    });
    renderPage();
    const row = screen.getByRole("row", { name: /12-28/ });
    expect(within(row).getByText("—")).toBeTruthy();
  });

  it("스냅샷이 하나뿐이면 7일 활성 증감을 생략한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5)],
      isError: false,
      isPending: false,
    });
    renderPage();
    const card = screen.getByRole("group", { name: "7일 활성" });
    expect(card.textContent).not.toMatch(/▲|▼|변동 없음/);
  });

  it("근사·순증 도움말을 화면에 보여 주고 열 머리와 연결한다", () => {
    renderPage();
    expect(screen.getByText("앱·웹을 연 시각 기준 근사예요")).toBeTruthy();
    expect(screen.getByText("해지와 상쇄된 순증이에요")).toBeTruthy();
    expect(screen.getByRole("table", { name: "관리자 통계" })).toBeTruthy();
    expect(
      screen
        .getByRole("columnheader", { name: "7일 활성(근사)" })
        .getAttribute("aria-describedby"),
    ).toBe("hint-active");
  });

  it("불러오는 중에는 status를 보여 준다", () => {
    m.useAdminStats.mockReturnValue({
      data: undefined,
      isError: false,
      isPending: true,
    });
    renderPage();
    expect(screen.getByRole("status").textContent).toBe("불러오는 중…");
  });

  it("최신 스냅샷이 어제면 'MM-DD 기준'만 보이고 경고는 없다", () => {
    renderPage();
    expect(screen.getByText("12-28 기준")).toBeTruthy();
    expect(screen.queryByText(/최근 스냅샷이 없어요/)).toBeNull();
  });

  it("최근 크론이 빠졌으면 어제까지 스냅샷 없음 행을 만들고 경고한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-25", 12, 5), snap("2026-12-24", 9, 2)],
      isError: false,
      isPending: false,
    });
    renderPage();
    expect(screen.getByRole("alert").textContent).toBe(
      "최근 스냅샷이 없어요 (12-25 이후)",
    );
    expect(screen.getByText("12-25 기준")).toBeTruthy();
    for (const d of ["12-28", "12-27", "12-26"]) {
      expect(
        within(screen.getByRole("row", { name: new RegExp(d) })).getByText(
          "스냅샷 없음",
        ),
      ).toBeTruthy();
    }
  });

  it("00:00~01:00 KST에는 60분 여유로 전날 공백을 만들지 않는다", () => {
    vi.setSystemTime(new Date("2026-12-28T15:50:00Z")); // 12-29 00:50 KST
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-27", 12, 5)],
      isError: false,
      isPending: false,
    });
    renderPage();
    expect(screen.queryByText(/최근 스냅샷이 없어요/)).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(1 + 1);
  });

  it("직전 스냅샷이 하루 전이 아니면 7일 활성 증감을 생략한다", () => {
    m.useAdminStats.mockReturnValue({
      data: [snap("2026-12-28", 12, 5), snap("2026-12-26", 9, 2)],
      isError: false,
      isPending: false,
    });
    renderPage();
    expect(
      screen.getByRole("group", { name: "7일 활성" }).textContent,
    ).not.toMatch(/▲|▼|변동 없음/);
  });
});
