import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleGetEvents } from "../handlers/events";
import type { Env } from "../env";

vi.mock("@tododo/worker-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tododo/worker-auth")>()),
  verifyFirebaseIdToken: vi.fn(),
}));
vi.mock("../tokenStore", () => ({
  getTokenRecord: vi.fn(),
  deleteTokenRecord: vi.fn(),
}));
vi.mock("../googleOAuth", () => ({
  refreshAccessToken: vi.fn(),
}));

const makeEnv = (): Env => ({
  CALENDAR_TOKENS: {} as never,
  FIREBASE_PROJECT_ID: "tododo-test",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  CLIENT_APP_URL: "https://app.example.com",
  APPLE_SERVICES_ID: "com.example.web",
  APPLE_TEAM_ID: "TEAM123",
  APPLE_SIGNIN_KEY_ID: "KEY123",
  APPLE_SIGNIN_PRIVATE_KEY: "unused",
});

const makeRequest = () =>
  new Request("https://proxy.example.com/events", {
    headers: { Authorization: "Bearer valid-token" },
  });

describe("handleGetEvents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("연동되지 않은 사용자면 빈 이벤트 배열을 반환한다", async () => {
    const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
    const { getTokenRecord } = await import("../tokenStore");
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: "user-1", premium: true, premiumUntil: null, identities: {} });
    vi.mocked(getTokenRecord).mockResolvedValue(null);

    const response = await handleGetEvents(makeRequest(), makeEnv());
    const body = (await response.json()) as { events: unknown[] };
    expect(body.events).toEqual([]);
  });

  it("구글 이벤트를 title/start/end 형태로 매핑해 반환한다", async () => {
    const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
    const { getTokenRecord } = await import("../tokenStore");
    const { refreshAccessToken } = await import("../googleOAuth");

    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: "user-1", premium: true, premiumUntil: null, identities: {} });
    vi.mocked(getTokenRecord).mockResolvedValue({ refreshToken: "rt" });
    vi.mocked(refreshAccessToken).mockResolvedValue({ access_token: "at", expires_in: 3600 });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          items: [
            {
              id: "g-event-1",
              summary: "팀 회의",
              start: { date: "2026-09-05" },
              end: { date: "2026-09-06" },
            },
          ],
        }),
      }),
    );

    const response = await handleGetEvents(makeRequest(), makeEnv());
    const body = (await response.json()) as { events: unknown[] };
    expect(body.events).toEqual([
      { id: "g-event-1", title: "팀 회의", start: "2026-09-05", end: "2026-09-06" },
    ]);
  });

  it("premium이 아니면 403 PREMIUM_REQUIRED를 반환한다", async () => {
    const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: "user-1", premium: false, premiumUntil: null, identities: {} });

    const response = await handleGetEvents(makeRequest(), makeEnv());
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("PREMIUM_REQUIRED");
  });

  describe("일정이 여러 쪽일 때", () => {
    const setup = async () => {
      const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
      const { getTokenRecord } = await import("../tokenStore");
      const { refreshAccessToken } = await import("../googleOAuth");
      vi.mocked(verifyFirebaseIdToken).mockResolvedValue({ uid: "user-1", premium: true, premiumUntil: null, identities: {} });
      vi.mocked(getTokenRecord).mockResolvedValue({ refreshToken: "rt" });
      vi.mocked(refreshAccessToken).mockResolvedValue({ access_token: "at", expires_in: 3600 });
    };
    const page = (id: string, nextPageToken?: string) => ({
      ok: true,
      json: async () => ({
        items: [{ id, summary: id, start: { date: "2026-09-05" }, end: { date: "2026-09-06" } }],
        nextPageToken,
      }),
    });

    it("nextPageToken이 없을 때까지 같은 범위로 이어 받아 합친다", async () => {
      await setup();
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(page("a", "t2"))
        .mockResolvedValueOnce(page("b", "t3"))
        .mockResolvedValueOnce(page("c"));
      vi.stubGlobal("fetch", fetchMock);

      const response = await handleGetEvents(makeRequest(), makeEnv());
      const body = (await response.json()) as { events: { id: string }[] };

      expect(body.events.map((e) => e.id)).toEqual(["a", "b", "c"]);
      const params = fetchMock.mock.calls.map(([url]) => new URL(url as string).searchParams);
      expect(params.map((p) => p.get("pageToken"))).toEqual([null, "t2", "t3"]);
      expect(params.map((p) => p.get("maxResults"))).toEqual(["2500", "2500", "2500"]);
      // nextPageToken을 fields에서 빠뜨리면 첫 쪽에서 조용히 끝난다
      expect(params[0].get("fields")).toBe("nextPageToken,items(id,summary,start,end)");
      // 쪽마다 timeMin·timeMax가 달라지면 구글이 pageToken을 거부한다
      expect(new Set(params.map((p) => `${p.get("timeMin")}|${p.get("timeMax")}`)).size).toBe(1);
    });

    it("중간 쪽이 실패하면 일부만 주지 않고 502를 반환한다", async () => {
      await setup();
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(page("a", "t2")).mockResolvedValueOnce({ ok: false, status: 500 }),
      );

      const response = await handleGetEvents(makeRequest(), makeEnv());
      expect(response.status).toBe(502);
    });

    it("구글이 nextPageToken을 계속 줘도 10쪽에서 멈추고 받은 만큼 반환한다", async () => {
      await setup();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const fetchMock = vi.fn().mockImplementation(async () => page("x", "again"));
      vi.stubGlobal("fetch", fetchMock);

      const response = await handleGetEvents(makeRequest(), makeEnv());
      const body = (await response.json()) as { events: unknown[] };

      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(10);
      expect(body.events).toHaveLength(10);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
    });
  });
});
