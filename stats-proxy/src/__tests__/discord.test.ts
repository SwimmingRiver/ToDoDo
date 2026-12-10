import { describe, it, expect, vi } from "vitest";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { notifyFailure, notifySummary } from "../discord";

describe("notifyFailure", () => {
  it("날짜·단계·원인을 담고 멘션을 막는다", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    await notifyFailure("https://hook", "2026-12-28", "billing", "entitlements 조회 실패 (500)", fetchFn as unknown as typeof fetch);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hook");
    const body = JSON.parse(init.body as string);
    expect(body.content).toBe("관리자 통계 스냅샷 실패 (2026-12-28)\n단계: billing\n원인: entitlements 조회 실패 (500)");
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });

  it("실패 응답이면 throw한다", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 500 }));
    await expect(notifyFailure("https://hook", "d", "s", "e", fetchFn as unknown as typeof fetch)).rejects.toThrow("500");
  });
});

const SNAP: AdminStatsSnapshot = {
  version: 1,
  date: "2026-12-28",
  signups: { total: 5, google: 3, apple: 2 },
  active: { d1: 12, d7: 40, d30: 90 },
  returning: { cohortSize: 4, returned: 1 },
  users: { total: 120 },
  billing: {
    trialStarted: { web: 1, apple: 2, google: 0 },
    trialing: { web: 3, apple: 4, google: 1 },
    activePaid: { paddle: 6, apple: 2, google: 0 },
    cancelScheduled: 1,
  },
  todos: { created: 77 },
  meta: { generatedAt: "2026-12-28T15:10:00.000Z", durationMs: 1234 },
};

describe("notifySummary", () => {
  it("스냅샷 숫자를 요약하고 멘션을 막는다", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    await notifySummary("https://hook", SNAP, fetchFn as unknown as typeof fetch);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hook");
    const body = JSON.parse(init.body as string);
    expect(body.content).toBe(
      [
        "관리자 통계 (2026-12-28)",
        "가입 5 (Google 3 · Apple 2) · 전체 사용자 120",
        "활성 1일 12 · 7일 40 · 30일 90",
        "D-7 재방문 1/4",
        "새 체험 3 · 체험 중 8",
        "유료 8 (웹 6 · Apple 2 · Google 0) · 해지 예정 1",
        "할 일 생성 77",
      ].join("\n"),
    );
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });

  it("실패 응답이면 throw한다", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 500 }));
    await expect(notifySummary("https://hook", SNAP, fetchFn as unknown as typeof fetch)).rejects.toThrow("500");
  });
});
