import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleOAuthConfirm } from "../handlers/oauthConfirm";
import type { Env } from "../env";

vi.mock("@tododo/worker-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tododo/worker-auth")>()),
  verifyFirebaseIdToken: vi.fn(),
}));
vi.mock("../tokenStore", () => ({
  setTokenRecord: vi.fn(),
  consumePendingConnection: vi.fn(),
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

const confirmRequest = (body: unknown, token: string | null = "valid-token"): Request =>
  new Request("https://proxy.example.com/oauth/confirm", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("handleOAuthConfirm", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
    vi.mocked(verifyFirebaseIdToken).mockResolvedValue({
      uid: "user-123",
      premium: true,
      premiumUntil: null,
      identities: {},
    });
  });

  it("인증이 없거나 틀리면 401, 대기 연결을 소비하지 않는다", async () => {
    const { verifyFirebaseIdToken } = await import("@tododo/worker-auth");
    const { consumePendingConnection } = await import("../tokenStore");
    vi.mocked(verifyFirebaseIdToken).mockRejectedValue(new Error("bad token"));
    const response = await handleOAuthConfirm(confirmRequest({ code: "c" }), makeEnv());
    expect(response.status).toBe(401);
    expect(vi.mocked(consumePendingConnection)).not.toHaveBeenCalled();
  });

  it("코드가 없거나 형식이 틀리면 400", async () => {
    const { consumePendingConnection } = await import("../tokenStore");
    for (const body of [{}, { code: 1 }, { code: "" }, { code: "x".repeat(200) }, "not-json"]) {
      const response = await handleOAuthConfirm(confirmRequest(body), makeEnv());
      expect(response.status).toBe(400);
    }
    expect(vi.mocked(consumePendingConnection)).not.toHaveBeenCalled();
  });

  it("만료·재사용·위조된 코드면 410 CONFIRM_EXPIRED", async () => {
    const { consumePendingConnection, setTokenRecord } = await import("../tokenStore");
    vi.mocked(consumePendingConnection).mockResolvedValue(null);
    const response = await handleOAuthConfirm(confirmRequest({ code: "pending-code" }), makeEnv());
    expect(response.status).toBe(410);
    expect(((await response.json()) as { error: string }).error).toBe("CONFIRM_EXPIRED");
    expect(vi.mocked(setTokenRecord)).not.toHaveBeenCalled();
  });

  it("연동을 시작한 사람과 확인한 사람이 다르면 403이고 토큰을 저장하지 않는다(F-1)", async () => {
    const { consumePendingConnection, setTokenRecord } = await import("../tokenStore");
    vi.mocked(consumePendingConnection).mockResolvedValue({ uid: "attacker-uid", refreshToken: "victim-rt" });
    const response = await handleOAuthConfirm(confirmRequest({ code: "pending-code" }), makeEnv());
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: string }).error).toBe("CONFIRM_MISMATCH");
    expect(vi.mocked(setTokenRecord)).not.toHaveBeenCalled();
  });

  it("같은 사람이면 그 uid로 토큰을 저장하고 ok", async () => {
    const { consumePendingConnection, setTokenRecord } = await import("../tokenStore");
    vi.mocked(consumePendingConnection).mockResolvedValue({ uid: "user-123", refreshToken: "rt" });
    const response = await handleOAuthConfirm(confirmRequest({ code: "pending-code" }), makeEnv());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(vi.mocked(consumePendingConnection)).toHaveBeenCalledWith(expect.anything(), "pending-code");
    expect(vi.mocked(setTokenRecord)).toHaveBeenCalledWith(expect.anything(), "user-123", { refreshToken: "rt" });
  });
});
