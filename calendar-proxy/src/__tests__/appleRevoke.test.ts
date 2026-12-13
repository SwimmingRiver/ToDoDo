import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { verifyFirebaseIdToken } from "@tododo/worker-auth";
import { handleAppleRevoke } from "../handlers/appleRevoke";
import { createAppleClientSecret } from "../appleClientSecret";
import type { Env } from "../env";

vi.mock("@tododo/worker-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tododo/worker-auth")>()),
  verifyFirebaseIdToken: vi.fn(),
}));

const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64urlDecode = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

let pair: CryptoKeyPair;
let pem: string;
beforeAll(async () => {
  pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const der = b64((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  // .p8 파일처럼 64자마다 줄바꿈한다.
  pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
});

const makeEnv = (): Env => ({
  CALENDAR_TOKENS: {} as never,
  FIREBASE_PROJECT_ID: "tododo-test",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  CLIENT_APP_URL: "https://app.example.com",
  APPLE_SERVICES_ID: "com.example.web",
  APPLE_TEAM_ID: "TEAM123",
  APPLE_SIGNIN_KEY_ID: "KEY123",
  APPLE_SIGNIN_PRIVATE_KEY: pem,
});

const makeRequest = (body: string | null = JSON.stringify({ code: "the-code" }), auth = "Bearer valid-token") =>
  new Request("https://proxy.example.com/apple/revoke", {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    body,
  });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const formOf = (init: RequestInit | undefined) => new URLSearchParams(String(init?.body));

describe("createAppleClientSecret", () => {
  it("ES256 헤더·Apple 클레임으로 서명하고 공개키로 검증된다", async () => {
    const now = new Date("2030-01-01T00:00:00Z");
    const jwt = await createAppleClientSecret(
      { teamId: "TEAM123", keyId: "KEY123", servicesId: "com.example.web", privateKeyPem: pem },
      now,
    );
    const [h, p, s] = jwt.split(".");
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(h)))).toEqual({ alg: "ES256", kid: "KEY123" });
    const iat = now.getTime() / 1000;
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(p)))).toEqual({
      iss: "TEAM123",
      iat,
      exp: iat + 300,
      aud: "https://appleid.apple.com",
      sub: "com.example.web",
    });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pair.publicKey,
      b64urlDecode(s),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
  });
});

describe("handleAppleRevoke", () => {
  const fetchFn = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.mocked(verifyFirebaseIdToken).mockReset().mockResolvedValue({ uid: "u1", premium: false } as never);
    fetchFn.mockReset().mockImplementation(async (url) =>
      String(url).endsWith("/auth/token")
        ? json({ access_token: "at", refresh_token: "rt", token_type: "Bearer" })
        : new Response(null, { status: 200 }),
    );
  });

  it("Firebase 인증에 실패하면 401이고 Apple을 부르지 않는다", async () => {
    vi.mocked(verifyFirebaseIdToken).mockRejectedValue(new Error("bad"));
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(401);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    ["JSON이 아님", "not-json"],
    ["code 없음", JSON.stringify({})],
    ["code 빈 문자열", JSON.stringify({ code: "" })],
  ])("본문이 잘못되면(%s) 400이고 Apple을 부르지 않는다", async (_label, body) => {
    const res = await handleAppleRevoke(makeRequest(body), makeEnv(), fetchFn);
    expect(res.status).toBe(400);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("code를 요청 origin의 /apple/callback redirect_uri로 교환하고 refresh_token을 해지한다(204)", async () => {
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(204);
    expect(fetchFn).toHaveBeenCalledTimes(2);

    const [tokenUrl, tokenInit] = fetchFn.mock.calls[0];
    expect(String(tokenUrl)).toBe("https://appleid.apple.com/auth/token");
    const tokenForm = formOf(tokenInit);
    expect(tokenForm.get("client_id")).toBe("com.example.web");
    expect(tokenForm.get("code")).toBe("the-code");
    expect(tokenForm.get("grant_type")).toBe("authorization_code");
    expect(tokenForm.get("redirect_uri")).toBe("https://proxy.example.com/apple/callback");
    expect(tokenForm.get("client_secret")?.split(".")).toHaveLength(3);

    const [revokeUrl, revokeInit] = fetchFn.mock.calls[1];
    expect(String(revokeUrl)).toBe("https://appleid.apple.com/auth/revoke");
    const revokeForm = formOf(revokeInit);
    expect(revokeForm.get("client_id")).toBe("com.example.web");
    expect(revokeForm.get("token")).toBe("rt");
    expect(revokeForm.get("token_type_hint")).toBe("refresh_token");
    expect(revokeForm.get("client_secret")).toBe(tokenForm.get("client_secret"));
  });

  it("refresh_token이 없으면 access_token으로 해지한다", async () => {
    fetchFn.mockImplementation(async (url) =>
      String(url).endsWith("/auth/token") ? json({ access_token: "at" }) : new Response(null, { status: 200 }),
    );
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(204);
    const revokeForm = formOf(fetchFn.mock.calls[1][1]);
    expect(revokeForm.get("token")).toBe("at");
    expect(revokeForm.get("token_type_hint")).toBe("access_token");
  });

  it("Apple이 교환을 거절하면(4xx) 400과 Apple 오류 코드만 돌려주고 해지를 부르지 않는다", async () => {
    fetchFn.mockImplementation(async () => json({ error: "invalid_grant", error_description: "secret detail" }, 400));
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_grant" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("교환 응답이 JSON이 아니거나 5xx면 502", async () => {
    fetchFn.mockImplementation(async () => new Response("<html>down</html>", { status: 503 }));
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(502);
  });

  it("교환은 됐는데 토큰이 없으면 502", async () => {
    fetchFn.mockImplementation(async () => json({ token_type: "Bearer" }));
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(502);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("해지 호출이 실패하면 502", async () => {
    fetchFn.mockImplementation(async (url) =>
      String(url).endsWith("/auth/token") ? json({ refresh_token: "rt" }) : json({ error: "invalid_client" }, 400),
    );
    const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "invalid_client" });
  });

  it("응답·로그에 code·토큰·키가 들어가지 않는다", async () => {
    const logs: unknown[] = [];
    const spies = (["log", "warn", "error"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...a) => void logs.push(...a)),
    );
    fetchFn.mockImplementation(async () => json({ error: "invalid_grant" }, 400));
    try {
      const res = await handleAppleRevoke(makeRequest(), makeEnv(), fetchFn);
      const text = (await res.text()) + JSON.stringify(logs);
      expect(text).not.toContain("the-code");
      expect(text).not.toContain("PRIVATE KEY");
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});
