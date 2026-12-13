import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { Platform } from "react-native";

const mockSignInAsync = jest.fn<(options: unknown) => Promise<unknown>>();
const mockIsAvailableAsync = jest.fn<() => Promise<boolean>>();
jest.mock("expo-apple-authentication", () => ({
  signInAsync: (options: unknown) => mockSignInAsync(options),
  isAvailableAsync: () => mockIsAvailableAsync(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

jest.mock("expo-crypto", () => ({
  randomUUID: () => "raw-nonce",
  digestStringAsync: async (algorithm: string, data: string) => `hash(${algorithm}:${data})`,
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
}));

const mockAuth = { currentUser: null };
// import가 위로 끌어올려져 팩토리가 먼저 실행되므로 getter로 늦게 읽는다.
jest.mock("../../firebase", () => ({
  get auth() {
    return mockAuth;
  },
}));

const mockCredential = jest.fn((options: unknown) => ({ credential: options }));
const mockSignInWithCredential = jest.fn<(auth: unknown, credential: unknown) => Promise<unknown>>();
const mockUpdateProfile = jest.fn<(user: unknown, profile: unknown) => Promise<void>>();
jest.mock("firebase/auth", () => ({
  OAuthProvider: function (providerId: string) {
    return { credential: (options: object) => mockCredential({ providerId, ...options }) };
  },
  signInWithCredential: (auth: unknown, credential: unknown) => mockSignInWithCredential(auth, credential),
  updateProfile: (user: unknown, profile: unknown) => mockUpdateProfile(user, profile),
}));

const mockAuthorizeWeb = jest.fn<(p: { withScopes: boolean }) => Promise<unknown>>();
jest.mock("../appleWebAuth", () => ({
  authorizeWithAppleWeb: (p: { withScopes: boolean }) => mockAuthorizeWeb(p),
}));

const mockReportError = jest.fn<(error: unknown, feature: string) => void>();
jest.mock("../../shared/lib/sentry", () => ({
  reportError: (error: unknown, feature: string) => mockReportError(error, feature),
}));

import { APPLE_ACCOUNT_MISMATCH, isAppleSignInAvailable, needsAppleRevoke, revokeAppleSignIn, signInWithApple } from "../appleSignIn";

// Apple id_token(JWT)의 payload만 의미 있게 만든다 — 해지는 sub로 가입 계정과 대조한다.
const appleJwt = (sub: string) => `h.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.s`;

const onAndroid = async (fn: () => Promise<void>) => {
  const restore = jest.replaceProperty(Platform, "OS", "android");
  try {
    await fn();
  } finally {
    restore.restore();
  }
};

const user = { uid: "u1", displayName: null };

describe("signInWithApple", () => {
  beforeEach(() => {
    mockSignInAsync.mockReset().mockResolvedValue({
      identityToken: "id-token",
      fullName: { givenName: "수영", familyName: "강" },
    });
    mockCredential.mockClear();
    mockSignInWithCredential.mockReset().mockResolvedValue({ user });
    mockUpdateProfile.mockReset().mockResolvedValue(undefined);
  });

  it("Apple에는 SHA-256 해시 nonce를, Firebase에는 원본 nonce를 넘긴다", async () => {
    await signInWithApple();

    expect(mockSignInAsync).toHaveBeenCalledWith({ requestedScopes: [0, 1], nonce: "hash(SHA-256:raw-nonce)" });
    expect(mockCredential).toHaveBeenCalledWith({ providerId: "apple.com", idToken: "id-token", rawNonce: "raw-nonce" });
    expect(mockSignInWithCredential).toHaveBeenCalledWith(mockAuth, expect.anything());
  });

  it("한국어 이름은 성+이름 순서로 저장한다", async () => {
    await signInWithApple();
    expect(mockUpdateProfile).toHaveBeenCalledWith(user, { displayName: "강수영" });
  });

  it("이름이 없으면(두 번째 로그인부터) updateProfile을 부르지 않는다", async () => {
    mockSignInAsync.mockResolvedValue({ identityToken: "id-token", fullName: null });
    await signInWithApple();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  it("updateProfile이 실패해도 로그인은 성공한다", async () => {
    mockUpdateProfile.mockRejectedValue(new Error("network"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(signInWithApple()).resolves.toEqual({ user });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("identityToken이 없으면 실패하고 Firebase에 로그인하지 않는다", async () => {
    mockSignInAsync.mockResolvedValue({ identityToken: null, fullName: null });
    await expect(signInWithApple()).rejects.toThrow();
    expect(mockSignInWithCredential).not.toHaveBeenCalled();
  });
});

describe("isAppleSignInAvailable", () => {
  it("iOS에서 기기가 지원하면 true", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "ios");
    mockIsAvailableAsync.mockResolvedValue(true);
    try {
      await expect(isAppleSignInAvailable()).resolves.toBe(true);
    } finally {
      restore.restore();
    }
  });

  describe("안드로이드", () => {
    const saved = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL;
    afterEach(() => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = saved;
    });

    it("안드로이드에서 isAppleSignInAvailable은 웹 흐름이라 묻지 않고 true", async () => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "https://cal.example";
      mockIsAvailableAsync.mockReset().mockResolvedValue(false);
      await onAndroid(async () => {
        await expect(isAppleSignInAvailable()).resolves.toBe(true);
        expect(mockIsAvailableAsync).not.toHaveBeenCalled();
      });
    });

    it("안드로이드에서 콜백 서버 주소가 비면 false(버튼을 숨긴다)", async () => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "";
      await onAndroid(async () => {
        await expect(isAppleSignInAvailable()).resolves.toBe(false);
      });
    });
  });
});

describe("needsAppleRevoke", () => {
  it("needsAppleRevoke는 플랫폼과 무관하게 Apple 사용자면 true", async () => {
    const apple = { providerData: [{ providerId: "apple.com" }] } as never;
    const google = { providerData: [{ providerId: "google.com" }] } as never;
    expect(needsAppleRevoke(apple)).toBe(true);
    expect(needsAppleRevoke(google)).toBe(false);
    await onAndroid(async () => {
      expect(needsAppleRevoke(apple)).toBe(true);
      expect(needsAppleRevoke(google)).toBe(false);
    });
  });
});

describe("signInWithApple (안드로이드 웹 흐름)", () => {
  beforeEach(() => {
    mockSignInAsync.mockReset();
    mockAuthorizeWeb.mockReset().mockResolvedValue({
      idToken: "web-id-token",
      code: "c",
      givenName: "수영",
      familyName: "강",
      rawNonce: "web-raw-nonce",
    });
    mockCredential.mockClear();
    mockSignInWithCredential.mockReset().mockResolvedValue({ user });
    mockUpdateProfile.mockReset().mockResolvedValue(undefined);
  });

  it("안드로이드 signInWithApple은 웹 흐름 토큰과 rawNonce로 로그인한다", async () => {
    await onAndroid(async () => {
      await signInWithApple();
      expect(mockAuthorizeWeb).toHaveBeenCalledWith({ withScopes: true });
      expect(mockSignInAsync).not.toHaveBeenCalled();
      expect(mockCredential).toHaveBeenCalledWith({
        providerId: "apple.com",
        idToken: "web-id-token",
        rawNonce: "web-raw-nonce",
      });
    });
  });

  it("안드로이드 첫 가입이면 이름을 한국어 순서로 저장한다", async () => {
    await onAndroid(async () => {
      await signInWithApple();
      expect(mockUpdateProfile).toHaveBeenCalledWith(user, { displayName: "강수영" });
    });
  });

  it("안드로이드 이름 저장이 실패해도 로그인 결과를 돌려준다", async () => {
    mockUpdateProfile.mockRejectedValue(new Error("network"));
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await onAndroid(async () => {
        await expect(signInWithApple()).resolves.toEqual({ user });
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("안드로이드에서 웹 흐름 취소 오류는 그대로 던지고 Firebase에 로그인하지 않는다", async () => {
    const cancelled = Object.assign(new Error("closed"), { code: "ERR_REQUEST_CANCELED" });
    mockAuthorizeWeb.mockRejectedValue(cancelled);
    mockReportError.mockClear();
    await onAndroid(async () => {
      await expect(signInWithApple()).rejects.toBe(cancelled);
      expect(mockSignInWithCredential).not.toHaveBeenCalled();
      expect(mockReportError).not.toHaveBeenCalled();
    });
  });

  it("안드로이드에서 취소가 아닌 Apple 오류는 Sentry(auth)에 보고하고 그대로 던진다", async () => {
    const failed = Object.assign(new Error("apple"), { code: "apple/invalid_client" });
    mockAuthorizeWeb.mockRejectedValue(failed);
    mockReportError.mockClear();
    await onAndroid(async () => {
      await expect(signInWithApple()).rejects.toBe(failed);
      expect(mockReportError).toHaveBeenCalledWith(failed, "auth");
    });
  });

  it("안드로이드에서 Firebase가 웹 토큰을 거절하면 Sentry(auth)에 보고하고 그대로 던진다", async () => {
    const rejected = Object.assign(new Error("bad"), { code: "auth/invalid-credential" });
    mockSignInWithCredential.mockRejectedValue(rejected);
    mockReportError.mockClear();
    await onAndroid(async () => {
      await expect(signInWithApple()).rejects.toBe(rejected);
    });
    expect(mockReportError).toHaveBeenCalledWith(rejected, "auth");
  });

  it("안드로이드에서 다른 방식으로 가입된 이메일 오류는 화면이 안내하므로 보고하지 않는다", async () => {
    const exists = Object.assign(new Error("exists"), { code: "auth/account-exists-with-different-credential" });
    mockSignInWithCredential.mockRejectedValue(exists);
    mockReportError.mockClear();
    await onAndroid(async () => {
      await expect(signInWithApple()).rejects.toBe(exists);
    });
    expect(mockReportError).not.toHaveBeenCalled();
  });
});

describe("revokeAppleSignIn", () => {
  const fetchMock = jest.fn<typeof fetch>();
  const revokeUser = { getIdToken: async () => "firebase-id-token", providerData: [{ providerId: "apple.com", uid: "apple-sub" }] };

  beforeEach(() => {
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = "api-key";
    fetchMock.mockReset().mockImplementation(async () => new Response("{}", { status: 200 }));
    global.fetch = fetchMock;
  });

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  });

  it("다시 받은 인증 코드를 tokenType CODE로 Identity Toolkit에 보내 해지한다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: "auth-code" });
    await revokeAppleSignIn(revokeUser);

    expect(mockSignInAsync).toHaveBeenCalledWith({ requestedScopes: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=api-key");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({
      providerId: "apple.com",
      tokenType: "CODE",
      token: "auth-code",
      idToken: "firebase-id-token",
    });
  });

  // 실기 확인(11-23): 헤더가 없으면 Firebase가 웹 Services ID로 코드를 교환해 Apple이
  // "client_id mismatch"로 거절한다. 앱 코드는 번들 ID로 발급되므로 번들 ID를 알려야 한다.
  it("Firebase가 앱 번들 ID로 코드를 교환하도록 X-Ios-Bundle-Identifier를 app.json 값으로 보낸다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: "auth-code" });
    await revokeAppleSignIn(revokeUser);

    const appJson = jest.requireActual<{ expo: { ios: { bundleIdentifier: string } } }>("../../../app.json");
    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>)["X-Ios-Bundle-Identifier"]).toBe(appJson.expo.ios.bundleIdentifier);
  });

  it("해지 응답이 실패면 던진다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: "auth-code" });
    fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
    await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow("400");
  });

  it("해지 실패 시 Identity Toolkit의 오류 메시지를 에러에 담는다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: "auth-code" });
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { code: 400, message: "INVALID_IDP_RESPONSE : client_id mismatch" } }), {
          status: 400,
        }),
    );
    await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow("400: INVALID_IDP_RESPONSE : client_id mismatch");
  });

  it("오류 응답이 JSON이 아니어도 상태 코드로 던진다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: "auth-code" });
    fetchMock.mockImplementation(async () => new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow("Apple 토큰 해지 실패 (502)");
  });

  it("인증 코드가 없으면 실패한다", async () => {
    mockSignInAsync.mockReset().mockResolvedValue({ authorizationCode: null });
    await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("안드로이드(Worker 직접 해지)", () => {
    const savedProxy = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL;
    beforeEach(() => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "https://cal.example";
      mockSignInAsync.mockReset();
      mockAuthorizeWeb.mockReset().mockResolvedValue({ idToken: appleJwt("apple-sub"), code: "web-code", givenName: null, familyName: null, rawNonce: "n" });
      fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    });
    afterEach(() => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = savedProxy;
    });

    it("안드로이드 해지는 scope 없이 받은 code를 Worker /apple/revoke에 Bearer로 보내고 Identity Toolkit은 부르지 않는다", async () => {
      await onAndroid(async () => {
        await revokeAppleSignIn(revokeUser);
      });
      expect(mockAuthorizeWeb).toHaveBeenCalledWith({ withScopes: false });
      expect(mockSignInAsync).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toBe("https://cal.example/apple/revoke");
      expect(init?.method).toBe("POST");
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer firebase-id-token");
      expect(JSON.parse(init?.body as string)).toEqual({ code: "web-code" });
    });

    it("안드로이드 Worker 해지가 실패하면 상태와 오류 코드로 던진다", async () => {
      fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
      await onAndroid(async () => {
        await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow(/400.*invalid_grant/);
      });
    });

    it("안드로이드에서 가입과 다른 Apple ID로 확인하면 해지 요청 없이 account-mismatch로 던진다", async () => {
      mockAuthorizeWeb.mockResolvedValue({ idToken: appleJwt("someone-else"), code: "web-code", givenName: null, familyName: null, rawNonce: "n" });
      await onAndroid(async () => {
        await expect(revokeAppleSignIn(revokeUser)).rejects.toMatchObject({ code: APPLE_ACCOUNT_MISMATCH });
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("안드로이드 Worker 해지가 15초 안에 응답하지 않으면 요청을 끊고 던진다", async () => {
      jest.useFakeTimers();
      try {
        fetchMock.mockImplementation(
          (_url, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
            }),
        );
        await onAndroid(async () => {
          const pending = revokeAppleSignIn(revokeUser);
          const settled = expect(pending).rejects.toThrow();
          await jest.advanceTimersByTimeAsync(15_000);
          await settled;
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it("안드로이드에서 콜백 서버 주소가 비면 브라우저를 열기 전에 던진다", async () => {
      process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL = "";
      await onAndroid(async () => {
        await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow();
      });
      expect(mockAuthorizeWeb).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("안드로이드 해지에서 code가 없으면 던진다", async () => {
    mockAuthorizeWeb.mockReset().mockResolvedValue({ idToken: appleJwt("apple-sub"), code: null, givenName: null, familyName: null, rawNonce: "n" });
    await onAndroid(async () => {
      await expect(revokeAppleSignIn(revokeUser)).rejects.toThrow();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
