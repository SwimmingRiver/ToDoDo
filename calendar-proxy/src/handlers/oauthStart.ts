import type { Env } from "../env";
import { verifyFirebaseIdToken, isAllowedOrigin } from "@tododo/worker-auth";
import { createOAuthState, type OAuthStateTarget } from "../tokenStore";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

export const buildAuthUrl = (state: string, redirectUri: string, clientId: string): string => {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    // 기본 캘린더(primary)만 읽고 쓰므로 "내가 소유한 캘린더"로 좁힌다. 공유받은 캘린더까지 여는
    // calendar.events는 필요 이상이다. Google OAuth 검증을 받은 뒤 scope를 바꾸면 재검증 대상이 될 수 있다.
    // 예전에 calendar.events로 연결한 사용자의 토큰은 그대로 동작한다.
    scope: "https://www.googleapis.com/auth/calendar.events.owned",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
};

export const handleOAuthStart = async (request: Request, env: Env): Promise<Response> => {
  const authHeader = request.headers.get("Authorization") ?? "";
  const idToken = authHeader.replace(/^Bearer\s+/i, "");

  if (!idToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  let uid: string;
  let premium: boolean;
  try {
    ({ uid, premium } = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID));
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!premium) {
    return new Response(JSON.stringify({ error: "PREMIUM_REQUIRED" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 로컬 개발(localhost)에서 연동을 시작해도 구글 동의 후 정확히 그 환경으로
  // 돌아와야 한다 — 되돌아갈 곳을 CLIENT_APP_URL(프로덕션)로 고정하면 로컬에서
  // 연동해도 markConnected()가 프로덕션 탭에서만 실행돼, 로컬 세션은 영원히
  // "연동 안 됨" 상태로 남는다(캘린더 동기화가 조용히 아무 요청도 안 보내는
  // 원인이었다). CORS 허용 목록과 동일한 기준으로 검증해 임의 오리진으로의
  // 오픈 리다이렉트는 막는다.
  const url = new URL(request.url);
  // confirm=1: 콜백 뒤 /oauth/confirm으로 본인 확인을 하는 클라이언트. 확인 없이 바로 저장하던 옛 흐름은
  // 동의 링크를 다른 사람에게 승인시켜 그 사람의 캘린더를 가져올 수 있어(F-1) 받지 않는다. 앱 1.0.0은
  // 이 값을 보내지 않으므로 새 연동이 실패하고, 1.1.0으로 올리거나 웹에서 연동해야 한다.
  if (url.searchParams.get("confirm") !== "1") {
    return new Response(JSON.stringify({ error: "UPDATE_REQUIRED" }), {
      status: 426,
      headers: { "Content-Type": "application/json" },
    });
  }
  // 앱은 Origin 헤더가 없고 돌아갈 곳이 고정 딥링크라 client=app으로 구분한다.
  let target: OAuthStateTarget;
  if (url.searchParams.get("client") === "app") {
    target = { kind: "app" };
  } else {
    const requestOrigin = request.headers.get("Origin");
    target = {
      kind: "web",
      returnOrigin: isAllowedOrigin(requestOrigin, env) ? requestOrigin : env.CLIENT_APP_URL,
    };
  }

  const state = await createOAuthState(env.CALENDAR_TOKENS, uid, target);
  const redirectUri = `${url.origin}/oauth/callback`;
  const authUrl = buildAuthUrl(state, redirectUri, env.GOOGLE_CLIENT_ID);

  return new Response(JSON.stringify({ authUrl }), {
    headers: { "Content-Type": "application/json" },
  });
};
