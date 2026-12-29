import type { Env } from "../env";
import { verifyFirebaseIdToken } from "@tododo/worker-auth";
import { consumePendingConnection, setTokenRecord } from "../tokenStore";

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// 확인 코드는 crypto.randomUUID()(36자). 넉넉히 잡되 KV 키로 아무 길이나 받지 않는다.
const MAX_CODE_LENGTH = 64;

const readCode = async (request: Request): Promise<string | null> => {
  try {
    const body = (await request.json()) as { code?: unknown };
    const code = body?.code;
    return typeof code === "string" && code.length > 0 && code.length <= MAX_CODE_LENGTH ? code : null;
  } catch {
    return null;
  }
};

/**
 * 콜백이 돌려준 1회용 확인 코드로 대기 연결을 확정한다. 로그인한 사용자의 uid가
 * 연동을 시작한 uid와 같을 때만 refresh token을 저장한다 — 다르면 다른 사람이
 * 만든 동의 링크를 승인한 것이므로(F-1) 저장하지 않고 대기 연결은 버린다.
 */
export const handleOAuthConfirm = async (request: Request, env: Env): Promise<Response> => {
  const authHeader = request.headers.get("Authorization") ?? "";
  const idToken = authHeader.replace(/^Bearer\s+/i, "");

  let uid: string;
  try {
    ({ uid } = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID));
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  const code = await readCode(request);
  if (!code) {
    return jsonResponse({ error: "INVALID_REQUEST" }, 400);
  }

  const pending = await consumePendingConnection(env.CALENDAR_TOKENS, code);
  if (!pending) {
    return jsonResponse({ error: "CONFIRM_EXPIRED" }, 410);
  }
  if (pending.uid !== uid) {
    console.warn("캘린더 연동 확인: 시작한 사용자와 확인한 사용자가 다름");
    return jsonResponse({ error: "CONFIRM_MISMATCH" }, 403);
  }

  await setTokenRecord(env.CALENDAR_TOKENS, uid, { refreshToken: pending.refreshToken });
  return jsonResponse({ ok: true });
};
