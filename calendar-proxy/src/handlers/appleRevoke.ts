import type { Env } from "../env";
import { verifyFirebaseIdToken } from "@tododo/worker-auth";
import { createAppleClientSecret } from "../appleClientSecret";

// 안드로이드 탈퇴 때 Apple 연결 해지. 웹 흐름 code는 이 Worker의 /apple/callback으로 발급되므로
// 같은 redirect_uri로 여기서 직접 교환해야 Apple이 받는다(Firebase revokeToken은 자기 주소를 대서
// invalid_grant로 거절된다 — 12-13 실기 확인). 무상태: code·토큰·키를 로그·응답·저장소에 남기지 않는다.
// 설계: docs/superpowers/specs/2026-12-13-android-apple-revoke-worker-design.md

const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";

const errorResponse = (status: number, error: string): Response =>
  new Response(JSON.stringify({ error }), { status, headers: { "Content-Type": "application/json" } });

const readJson = async (res: Response): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await res.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const readAppleError = (body: Record<string, unknown>, fallback: string): string =>
  typeof body.error === "string" ? body.error : fallback;

const readCode = async (request: Request): Promise<string | null> => {
  try {
    const body: unknown = await request.json();
    const code = (body as { code?: unknown } | null)?.code;
    return typeof code === "string" && code.length > 0 ? code : null;
  } catch {
    return null;
  }
};

export const handleAppleRevoke = async (
  request: Request,
  env: Env,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): Promise<Response> => {
  const idToken = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  try {
    await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID);
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  const code = await readCode(request);
  if (!code) return errorResponse(400, "invalid_request");

  const clientSecret = await createAppleClientSecret({
    teamId: env.APPLE_TEAM_ID,
    keyId: env.APPLE_SIGNIN_KEY_ID,
    servicesId: env.APPLE_SERVICES_ID,
    privateKeyPem: env.APPLE_SIGNIN_PRIVATE_KEY,
  });
  const form = { "Content-Type": "application/x-www-form-urlencoded" };

  const tokenRes = await fetchFn(APPLE_TOKEN_URL, {
    method: "POST",
    headers: form,
    body: new URLSearchParams({
      client_id: env.APPLE_SERVICES_ID,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: new URL("/apple/callback", request.url).toString(),
    }).toString(),
  });
  const tokenBody = await readJson(tokenRes);
  if (!tokenRes.ok) {
    const status = tokenRes.status >= 400 && tokenRes.status < 500 ? 400 : 502;
    return errorResponse(status, readAppleError(tokenBody, `apple_token_${tokenRes.status}`));
  }

  const [token, hint] =
    typeof tokenBody.refresh_token === "string"
      ? [tokenBody.refresh_token, "refresh_token"]
      : typeof tokenBody.access_token === "string"
        ? [tokenBody.access_token, "access_token"]
        : [null, null];
  if (!token || !hint) return errorResponse(502, "apple_no_token");

  const revokeRes = await fetchFn(APPLE_REVOKE_URL, {
    method: "POST",
    headers: form,
    body: new URLSearchParams({
      client_id: env.APPLE_SERVICES_ID,
      client_secret: clientSecret,
      token,
      token_type_hint: hint,
    }).toString(),
  });
  if (!revokeRes.ok) {
    return errorResponse(502, readAppleError(await readJson(revokeRes), `apple_revoke_${revokeRes.status}`));
  }
  return new Response(null, { status: 204 });
};
