import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { isUserCancelledSignIn } from "@tododo/core/dist/auth/index.js";

let mockUuidCount = 0;
const mockDigest = jest.fn(async (algorithm: string, data: string) => `hash(${algorithm}:${data})`);
jest.mock("expo-crypto", () => ({
  randomUUID: () => `uuid-${++mockUuidCount}`,
  digestStringAsync: (algorithm: string, data: string) => mockDigest(algorithm, data),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
}));

const mockOpenAuthSession = jest.fn<(url: string, redirect: string) => Promise<unknown>>();
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (url: string, redirect: string) => mockOpenAuthSession(url, redirect),
}));

import {
  APPLE_RETURN_URL,
  APPLE_SERVICES_ID,
  authorizeWithAppleWeb,
  buildAppleAuthUrl,
  parseAppleCallback,
} from "../appleWebAuth";

const codeOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return (error as { code?: unknown }).code;
  }
  throw new Error("던지지 않음");
};

describe("buildAppleAuthUrl", () => {
  it("authUrl: client_id·redirect_uri·response_type·response_mode·state·nonce", () => {
    const url = new URL(
      buildAppleAuthUrl({ redirectUri: "https://w.dev/apple/callback", state: "s", hashedNonce: "h", withScopes: true }),
    );
    expect(url.origin + url.pathname).toBe("https://appleid.apple.com/auth/authorize");
    expect(url.searchParams.get("client_id")).toBe(APPLE_SERVICES_ID);
    expect(APPLE_SERVICES_ID).toBe("com.swimmingriver.tododo.web");
    expect(url.searchParams.get("redirect_uri")).toBe("https://w.dev/apple/callback");
    expect(url.searchParams.get("response_type")).toBe("code id_token");
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(url.searchParams.get("scope")).toBe("name email");
    expect(url.searchParams.get("state")).toBe("s");
    expect(url.searchParams.get("nonce")).toBe("h");
  });

  it("withScopes:false면 scope 파라미터가 없다", () => {
    const url = new URL(
      buildAppleAuthUrl({ redirectUri: "https://w.dev/apple/callback", state: "s", hashedNonce: "h", withScopes: false }),
    );
    expect(url.searchParams.has("scope")).toBe(false);
  });
});

describe("parseAppleCallback", () => {
  it("콜백을 파싱해 토큰·코드·한글 이름을 돌려준다", () => {
    const url =
      "tododo://apple?id_token=t&code=c&state=s&given_name=%EC%88%98%EC%98%81&family_name=%EA%B0%95";
    expect(parseAppleCallback(url, "s")).toEqual({ idToken: "t", code: "c", givenName: "수영", familyName: "강" });
  });

  it("이름과 code가 없으면 null", () => {
    expect(parseAppleCallback("tododo://apple?id_token=t&state=s", "s")).toEqual({
      idToken: "t",
      code: null,
      givenName: null,
      familyName: null,
    });
  });

  it("state가 다르거나 없으면 apple/state-mismatch", () => {
    expect(codeOf(() => parseAppleCallback("tododo://apple?id_token=t&state=other", "s"))).toBe("apple/state-mismatch");
    expect(codeOf(() => parseAppleCallback("tododo://apple?id_token=t", "s"))).toBe("apple/state-mismatch");
  });

  it("user_cancelled_authorize는 ERR_REQUEST_CANCELED(isUserCancelledSignIn true)", () => {
    const code = codeOf(() => parseAppleCallback("tododo://apple?error=user_cancelled_authorize&state=s", "s"));
    expect(code).toBe("ERR_REQUEST_CANCELED");
    expect(isUserCancelledSignIn(code)).toBe(true);
  });

  it("다른 error는 apple/<error>", () => {
    expect(codeOf(() => parseAppleCallback("tododo://apple?error=invalid_request", "s"))).toBe("apple/invalid_request");
  });

  it("id_token이 없으면 apple/no-id-token", () => {
    expect(codeOf(() => parseAppleCallback("tododo://apple?state=s", "s"))).toBe("apple/no-id-token");
  });
});

describe("authorizeWithAppleWeb", () => {
  const original = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL;
  beforeEach(() => {
    mockUuidCount = 0;
    mockDigest.mockClear();
    mockOpenAuthSession.mockReset();
    process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "https://cal.example.dev";
  });
  afterEach(() => {
    process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = original;
  });

  // 브라우저가 연 authUrl의 state를 그대로 돌려주는 성공 응답
  const succeedWith = (extra: string) =>
    mockOpenAuthSession.mockImplementation(async (url) => {
      const state = new URL(url).searchParams.get("state");
      return { type: "success", url: `${APPLE_RETURN_URL}?id_token=t&state=${state}${extra}` };
    });

  it("콜백 주소는 EXPO_PUBLIC_CALENDAR_PROXY_URL + /apple/callback, 복귀 주소는 tododo://apple", async () => {
    succeedWith("");
    await authorizeWithAppleWeb({ withScopes: true });
    const [authUrl, redirect] = mockOpenAuthSession.mock.calls[0];
    expect(new URL(authUrl).searchParams.get("redirect_uri")).toBe("https://cal.example.dev/apple/callback");
    expect(redirect).toBe("tododo://apple");
  });

  it("nonce는 rawNonce의 SHA-256 해시이고 rawNonce를 함께 돌려준다", async () => {
    succeedWith("&code=c");
    const result = await authorizeWithAppleWeb({ withScopes: true });
    const [authUrl] = mockOpenAuthSession.mock.calls[0];
    expect(mockDigest).toHaveBeenCalledWith("SHA-256", result.rawNonce);
    expect(new URL(authUrl).searchParams.get("nonce")).toBe(`hash(SHA-256:${result.rawNonce})`);
    expect(new URL(authUrl).searchParams.get("state")).not.toBe(result.rawNonce);
    expect(result).toMatchObject({ idToken: "t", code: "c" });
  });

  it("브라우저 cancel·dismiss는 ERR_REQUEST_CANCELED", async () => {
    for (const type of ["cancel", "dismiss"]) {
      mockOpenAuthSession.mockResolvedValueOnce({ type });
      await expect(authorizeWithAppleWeb({ withScopes: true })).rejects.toMatchObject({ code: "ERR_REQUEST_CANCELED" });
    }
  });

  it("그 밖의 비성공은 apple/browser-<type>", async () => {
    mockOpenAuthSession.mockResolvedValueOnce({ type: "locked" });
    await expect(authorizeWithAppleWeb({ withScopes: true })).rejects.toMatchObject({ code: "apple/browser-locked" });
  });

  it("콜백 주소 환경변수가 비면 브라우저를 열지 않고 던진다", async () => {
    process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "";
    await expect(authorizeWithAppleWeb({ withScopes: true })).rejects.toThrow();
    expect(mockOpenAuthSession).not.toHaveBeenCalled();
  });
});
