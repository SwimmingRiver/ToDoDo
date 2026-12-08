import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { kstDayRange } from "@tododo/core/dist/adminStats/index.js";
import { fetchUserStats, parseExcludedUids } from "../authUsers";

const DAY = 86_400_000;
// 시스템 시간을 mock한 "지금"(KST 12-29 아침) 기준으로 D = 어제(12-28)를 얻는다.
const NOW = new Date("2026-12-28T15:10:00Z");

interface RawUser {
  localId: string;
  createdAt?: string;
  lastLoginAt?: string;
  lastRefreshAt?: string;
  providerUserInfo?: Array<{ providerId: string }>;
}

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("fetchUserStats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  const day = () => kstDayRange(new Date(), -1);
  const run = async (users: RawUser[], excluded = new Set<string>()) => {
    const fetchFn = vi.fn(async () => jsonRes({ users }));
    const stats = await fetchUserStats({
      projectId: "p",
      getToken: async () => "tok",
      day: day(),
      excluded,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    return { stats, fetchFn };
  };

  it("페이지를 nextPageToken으로 이어 받고 토큰이 없으면 멈춘다", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(jsonRes({ users: [{ localId: "a" }], nextPageToken: "t1" }))
      .mockResolvedValueOnce(jsonRes({ users: [{ localId: "b" }] }));
    const stats = await fetchUserStats({
      projectId: "p",
      getToken: async () => "tok",
      day: day(),
      excluded: new Set(),
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn.mock.calls[0][0]).toBe(
      "https://identitytoolkit.googleapis.com/v1/projects/p/accounts:batchGet?maxResults=1000",
    );
    expect(fetchFn.mock.calls[1][0]).toBe(
      "https://identitytoolkit.googleapis.com/v1/projects/p/accounts:batchGet?maxResults=1000&nextPageToken=t1",
    );
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBe("Bearer tok");
    expect(stats.users.total).toBe(2);
  });

  it("D에 가입한 google 사용자는 signups total·google에 센다", async () => {
    const d = day();
    const { stats } = await run([
      { localId: "a", createdAt: String(d.startMs + 1000), providerUserInfo: [{ providerId: "google.com" }] },
    ]);
    expect(stats.signups).toEqual({ total: 1, google: 1, apple: 0 });
  });

  it("google·apple 둘 다 연결하면 각각 +1, total은 +1", async () => {
    const d = day();
    const { stats } = await run([
      {
        localId: "a",
        createdAt: String(d.startMs + 1000),
        providerUserInfo: [{ providerId: "google.com" }, { providerId: "apple.com" }],
      },
    ]);
    expect(stats.signups).toEqual({ total: 1, google: 1, apple: 1 });
  });

  it("D 밖 가입은 signups에 세지 않는다", async () => {
    const d = day();
    const { stats } = await run([
      { localId: "a", createdAt: String(d.endMs), providerUserInfo: [{ providerId: "google.com" }] },
      { localId: "b", createdAt: String(d.startMs - 1) },
    ]);
    expect(stats.signups.total).toBe(0);
  });

  it("활성 윈도우: D 안은 d1·d7·d30, D−3은 d7·d30, D−20은 d30만", async () => {
    const d = day();
    const iso = (ms: number) => new Date(ms).toISOString();
    const { stats } = await run([
      { localId: "a", lastRefreshAt: iso(d.startMs + 1000) },
      { localId: "b", lastRefreshAt: iso(d.startMs - 3 * DAY + 1000) },
      { localId: "c", lastRefreshAt: iso(d.startMs - 20 * DAY) },
      { localId: "d", lastRefreshAt: iso(d.startMs - 40 * DAY) },
    ]);
    expect(stats.active).toEqual({ d1: 1, d7: 2, d30: 3 });
  });

  it("lastRefreshAt이 없으면 lastLoginAt(ms)을 쓰고, 둘 다 없으면 활성 아님", async () => {
    const d = day();
    const { stats } = await run([
      { localId: "a", lastLoginAt: String(d.startMs + 5000) },
      { localId: "b" },
    ]);
    expect(stats.active).toEqual({ d1: 1, d7: 1, d30: 1 });
    expect(stats.users.total).toBe(2);
  });

  it("D 이후(실행 직전)의 활동도 d1·d7·d30에 모두 센다", async () => {
    const d = day();
    const { stats } = await run([{ localId: "a", lastRefreshAt: new Date(d.endMs + 60_000).toISOString() }]);
    expect(stats.active).toEqual({ d1: 1, d7: 1, d30: 1 });
  });

  it("재방문: D−7 가입자 중 가입+24h 이후 활동만 returned", async () => {
    const d = day();
    const created = d.startMs - 7 * DAY + 1000;
    const { stats } = await run([
      { localId: "a", createdAt: String(created), lastRefreshAt: new Date(created + DAY).toISOString() },
      { localId: "b", createdAt: String(created), lastRefreshAt: new Date(created + 3_600_000).toISOString() },
    ]);
    expect(stats.returning).toEqual({ cohortSize: 2, returned: 1 });
  });

  it("재방문 코호트 경계: D−6·D−8과 endMs−7d 정각은 제외, startMs−7d 정각은 포함", async () => {
    const d = day();
    const { stats } = await run([
      { localId: "in", createdAt: String(d.startMs - 7 * DAY) },
      { localId: "out-end", createdAt: String(d.endMs - 7 * DAY) },
      { localId: "d6", createdAt: String(d.startMs - 6 * DAY + 1000) },
      { localId: "d8", createdAt: String(d.startMs - 8 * DAY + 1000) },
    ]);
    expect(stats.returning.cohortSize).toBe(1);
  });

  it("제외 uid는 모든 카운트와 users.total에서 빠진다", async () => {
    const d = day();
    const { stats } = await run(
      [
        {
          localId: "x",
          createdAt: String(d.startMs + 1000),
          lastRefreshAt: new Date(d.startMs + 2000).toISOString(),
          providerUserInfo: [{ providerId: "google.com" }],
        },
        { localId: "y" },
      ],
      new Set(["x"]),
    );
    expect(stats.signups.total).toBe(0);
    expect(stats.active.d1).toBe(0);
    expect(stats.users.total).toBe(1);
  });

  it("providerUserInfo가 없는 사용자도 total·active에 센다", async () => {
    const d = day();
    const { stats } = await run([
      { localId: "a", createdAt: String(d.startMs + 1), lastRefreshAt: new Date(d.startMs + 2).toISOString() },
    ]);
    expect(stats.signups).toEqual({ total: 1, google: 0, apple: 0 });
    expect(stats.active.d1).toBe(1);
  });

  it("200이 아니면 상태 코드를 담은 Error를 던진다", async () => {
    const fetchFn = vi.fn(async () => new Response("no", { status: 403 }));
    await expect(
      fetchUserStats({
        projectId: "p",
        getToken: async () => "tok",
        day: day(),
        excluded: new Set(),
        fetchFn: fetchFn as unknown as typeof fetch,
      }),
    ).rejects.toThrow("accounts:batchGet 실패 (403)");
  });
});

describe("parseExcludedUids", () => {
  it("쉼표로 나누고 공백·빈 값을 버린다", () => {
    expect(parseExcludedUids(" a, b ,,")).toEqual(new Set(["a", "b"]));
  });
  it("undefined는 빈 Set", () => {
    expect(parseExcludedUids(undefined)).toEqual(new Set());
  });
});
