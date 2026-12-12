import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";

/**
 * 안드로이드 Apple 로그인 웹 흐름(설계 docs/superpowers/specs/2026-12-12-android-apple-login-design.md).
 *
 * 안드로이드엔 네이티브 Apple 로그인이 없어 Custom Tab으로 Apple authorize 페이지를 연다. Apple은
 * 결과를 https 주소로 form_post만 하므로 calendar-proxy의 /apple/callback이 받아 tododo://apple로 302한다.
 * - state: 이 앱이 시작한 로그인의 결과만 받는다(위조 POST 차단).
 * - nonce: id_token에 SHA-256(rawNonce)가 박히고 Firebase가 rawNonce로 대조한다 — 딥링크를 가로챈
 *   다른 앱은 rawNonce가 없어 토큰을 쓸 수 없다.
 */

/** 웹 Apple 로그인과 같은 Services ID(비밀 아님). */
export const APPLE_SERVICES_ID = "com.swimmingriver.tododo.web";
export const APPLE_RETURN_URL = "tododo://apple";
const AUTHORIZE_URL = "https://appleid.apple.com/auth/authorize";
/** core isUserCancelledSignIn이 취소로 보는 코드 — 화면이 조용히 넘긴다. */
const CANCELLED = "ERR_REQUEST_CANCELED";

export type AppleWebResult = {
  idToken: string;
  code: string | null;
  givenName: string | null;
  familyName: string | null;
};

const fail = (code: string, message: string): Error => Object.assign(new Error(message), { code });

export const buildAppleAuthUrl = (p: {
  redirectUri: string;
  state: string;
  hashedNonce: string;
  withScopes: boolean;
}): string => {
  const params = new URLSearchParams({
    client_id: APPLE_SERVICES_ID,
    redirect_uri: p.redirectUri,
    response_type: "code id_token",
    response_mode: "form_post",
    state: p.state,
    nonce: p.hashedNonce,
  });
  // 탈퇴 해지용 재인증은 이름·이메일이 필요 없다.
  if (p.withScopes) params.set("scope", "name email");
  return `${AUTHORIZE_URL}?${params.toString()}`;
};

// tododo://apple?… — RN의 URL 구현이 커스텀 스킴 쿼리를 다르게 다룰 수 있어 ? 뒤를 직접 읽는다.
const readQuery = (url: string): URLSearchParams => {
  const index = url.indexOf("?");
  return new URLSearchParams(index >= 0 ? url.slice(index + 1) : "");
};

export const parseAppleCallback = (url: string, expectedState: string): AppleWebResult => {
  const params = readQuery(url);
  const error = params.get("error");
  if (error === "user_cancelled_authorize") throw fail(CANCELLED, "Apple 로그인 취소");
  if (error) throw fail(`apple/${error}`, `Apple 로그인 실패: ${error}`);
  if (params.get("state") !== expectedState) throw fail("apple/state-mismatch", "Apple 로그인 state 불일치");
  const idToken = params.get("id_token");
  if (!idToken) throw fail("apple/no-id-token", "Apple 로그인 토큰을 받지 못했습니다");
  return {
    idToken,
    code: params.get("code") || null,
    givenName: params.get("given_name") || null,
    familyName: params.get("family_name") || null,
  };
};

export const authorizeWithAppleWeb = async (p: {
  withScopes: boolean;
}): Promise<AppleWebResult & { rawNonce: string }> => {
  // Expo가 빌드 시 인라인한다. 함수 안에서 읽어 테스트가 값을 바꿀 수 있게 한다.
  const proxyUrl = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL ?? "";
  if (!proxyUrl) throw new Error("Apple 로그인 서버 주소 미설정: EXPO_PUBLIC_CALENDAR_PROXY_URL");
  const rawNonce = Crypto.randomUUID();
  const state = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const authUrl = buildAppleAuthUrl({
    redirectUri: `${proxyUrl}/apple/callback`,
    state,
    hashedNonce,
    withScopes: p.withScopes,
  });
  const result = await WebBrowser.openAuthSessionAsync(authUrl, APPLE_RETURN_URL);
  if (result.type === "cancel" || result.type === "dismiss") throw fail(CANCELLED, "Apple 로그인 창을 닫음");
  if (result.type !== "success") throw fail(`apple/browser-${result.type}`, `Apple 로그인 창 오류: ${result.type}`);
  return { ...parseAppleCallback(result.url, state), rawNonce };
};
