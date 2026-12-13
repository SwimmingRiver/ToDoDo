import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { OAuthProvider, signInWithCredential, updateProfile } from "firebase/auth";
import type { User, UserCredential, UserInfo } from "firebase/auth";
import { Platform } from "react-native";
import { formatAppleDisplayName, isAccountExistsError, isUserCancelledSignIn } from "@tododo/core/dist/auth/index.js";
import { auth } from "../firebase";
import { reportError } from "../shared/lib/sentry";
import { authorizeWithAppleWeb } from "./appleWebAuth";

// iOS는 네이티브 창(expo-apple-authentication), 안드로이드는 웹 흐름(appleWebAuth.ts, 설계 2026-12-12)이다.

const isAppleUser = (user: Pick<User, "providerData">): boolean =>
  user.providerData.some((p) => p.providerId === "apple.com");

// 탈퇴 때 Apple 토큰 해지(확인 창)가 필요한지. 탈퇴 로직과 확인 창 안내가 같은 조건을 쓴다.
export const needsAppleRevoke = (user: Pick<User, "providerData">): boolean => isAppleUser(user);

// iOS는 기기 지원 여부를 묻는다. 안드로이드는 웹 흐름이라 콜백 서버(calendar-proxy) 주소만 있으면 쓸 수 있다 —
// 비어 있는 빌드에서 버튼을 보여 주면 누를 때마다 실패한다. Expo가 빌드 시 인라인하므로 함수 안에서 읽는다.
export const isAppleSignInAvailable = async (): Promise<boolean> =>
  Platform.OS === "ios" ? await AppleAuthentication.isAvailableAsync() : !!process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL;

// 이름은 첫 로그인 때만 온다. 한국어 순서로 보정하되 실패해도 로그인은 막지 않는다.
const saveAppleName = async (
  result: UserCredential,
  givenName: string | null | undefined,
  familyName: string | null | undefined,
): Promise<void> => {
  const name = formatAppleDisplayName(givenName, familyName);
  if (!name || name === result.user.displayName) return;
  try {
    await updateProfile(result.user, { displayName: name });
  } catch (error) {
    console.error("Apple 이름 보정 실패:", error);
  }
};

// 취소가 아닌 웹 흐름 실패(Apple 등록 오류·state 불일치 등)는 화면에 일반 문구만 뜨므로 Sentry로 알아챈다.
const authorizeOrReport = async (withScopes: boolean) => {
  try {
    return await authorizeWithAppleWeb({ withScopes });
  } catch (error) {
    if (!isUserCancelledSignIn((error as { code?: unknown } | null)?.code)) reportError(error, "auth");
    throw error;
  }
};

const signInWithAppleWeb = async (): Promise<UserCredential> => {
  const { idToken, rawNonce, givenName, familyName } = await authorizeOrReport(true);
  const credential = new OAuthProvider("apple.com").credential({ idToken, rawNonce });
  let result: UserCredential;
  try {
    result = await signInWithCredential(auth, credential);
  } catch (error) {
    // Firebase가 웹 토큰을 거절하면(nonce·Services ID 설정 등) 화면엔 일반 문구뿐이라 보고한다.
    // 다른 방식으로 가입된 이메일은 화면이 따로 안내하는 정상 흐름이라 뺀다.
    if (!isAccountExistsError((error as { code?: unknown } | null)?.code)) reportError(error, "auth");
    throw error;
  }
  await saveAppleName(result, givenName, familyName);
  return result;
};

export const signInWithApple = async (): Promise<UserCredential> => {
  if (Platform.OS !== "ios") return signInWithAppleWeb();
  // Apple엔 해시를, Firebase엔 원본을 넘겨 토큰 재사용을 막는다.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const { identityToken, fullName } = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce: hashedNonce,
  });
  if (!identityToken) throw new Error("Apple 로그인 토큰을 받지 못했습니다");
  const credential = new OAuthProvider("apple.com").credential({ idToken: identityToken, rawNonce });
  const result = await signInWithCredential(auth, credential);

  await saveAppleName(result, fullName?.givenName, fullName?.familyName);
  return result;
};

// app.json의 ios.bundleIdentifier와 같아야 한다(테스트가 확인).
const IOS_BUNDLE_ID = "com.swimmingriver.tododo";

// 탈퇴 전 Apple 토큰 해지. 새 인증 코드가 필요해 확인 창이 한 번 더 열린다(취소하면 그 오류가 그대로 던져진다).
// iOS: Firebase JS의 revokeAccessToken은 tokenType을 ACCESS_TOKEN으로 고정해 보낸다. iOS가 주는 건 인증 코드라
// 네이티브 SDK처럼 tokenType CODE로 Identity Toolkit을 직접 부른다. 번들 ID 헤더도 네이티브 SDK처럼 보낸다 —
// 없으면 Firebase가 웹 Services ID로 코드를 교환해 Apple이 "client_id mismatch"로 거절한다(11-23 실기 확인).
// 안드로이드: 웹 흐름 code는 Worker의 /apple/callback으로 발급돼, Firebase가 자기 주소로 교환하면
// "redirect_uri mismatch"로 거절된다(12-13 실기 확인). 그래서 같은 주소를 아는 Worker가 직접 교환·해지한다.
type RevokeUser = Pick<User, "getIdToken"> & { providerData: Pick<UserInfo, "providerId" | "uid">[] };

/** 탈퇴 확인 창에서 가입과 다른 Apple ID로 확인했다 — 화면이 "가입한 계정으로 다시" 안내한다. */
export const APPLE_ACCOUNT_MISMATCH = "apple/account-mismatch";
// Worker가 응답하지 않아도 탈퇴가 멈추지 않게 끊는다(끊기면 실패로 보고되고 탈퇴는 계속된다, 결정 A).
const WORKER_REVOKE_TIMEOUT_MS = 15_000;

// id_token의 sub(Apple 사용자 id). 서명 검증은 필요 없다 — 토큰은 Apple이 방금 이 앱에 준 것이고,
// 여기선 사용자가 엉뚱한 계정을 고르는 실수만 막는다.
const readAppleSub = (idToken: string): string | null => {
  try {
    const payload = idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { sub } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))) as { sub?: unknown };
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
};

const revokeViaWorker = async (user: RevokeUser): Promise<void> => {
  const proxyUrl = process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL ?? "";
  if (!proxyUrl) throw new Error("캘린더 서버 주소 미설정: EXPO_PUBLIC_CALENDAR_PROXY_URL");
  const { code, idToken } = await authorizeWithAppleWeb({ withScopes: false });
  if (!code) throw new Error("Apple 인증 코드를 받지 못했습니다");
  // 브라우저는 기억된 다른 Apple ID(가족 계정 등)로 확인할 수 있다. 그대로 해지하면 엉뚱한 계정이 풀리고
  // 가입 계정은 Apple 목록에 남는다.
  const linkedSub = user.providerData.find((p) => p.providerId === "apple.com")?.uid;
  if (readAppleSub(idToken) !== linkedSub) {
    throw Object.assign(new Error("가입한 Apple 계정과 다른 계정으로 확인했습니다"), { code: APPLE_ACCOUNT_MISMATCH });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WORKER_REVOKE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${proxyUrl}/apple/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ code }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`Apple 토큰 해지 실패 (${res.status}${await readWorkerError(res)})`);
};

// Worker 오류 본문은 { error: "<Apple 오류 코드>" }다.
const readWorkerError = async (res: Response): Promise<string> => {
  try {
    const body = (await res.json()) as { error?: unknown };
    return typeof body.error === "string" ? `: ${body.error}` : "";
  } catch {
    return "";
  }
};

export const revokeAppleSignIn = async (user: RevokeUser): Promise<void> => {
  if (Platform.OS !== "ios") return revokeViaWorker(user);
  const { authorizationCode } = await AppleAuthentication.signInAsync({ requestedScopes: [] });
  if (!authorizationCode) throw new Error("Apple 인증 코드를 받지 못했습니다");
  // Expo가 빌드 시 인라인한다. 함수 안에서 읽어 테스트가 값을 바꿀 수 있게 한다.
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "";
  const res = await fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Ios-Bundle-Identifier": IOS_BUNDLE_ID },
    body: JSON.stringify({
      providerId: "apple.com",
      tokenType: "CODE",
      token: authorizationCode,
      idToken: await user.getIdToken(),
    }),
  });
  if (!res.ok) throw new Error(`Apple 토큰 해지 실패 (${res.status}${await readErrorMessage(res)})`);
};

// Identity Toolkit 오류 본문의 error.message를 붙인다 — 상태 코드만으론 원인(예: client_id mismatch)을 알 수 없다.
const readErrorMessage = async (res: Response): Promise<string> => {
  try {
    const body = (await res.json()) as { error?: { message?: unknown } };
    return typeof body.error?.message === "string" ? `: ${body.error.message}` : "";
  } catch {
    return "";
  }
};
