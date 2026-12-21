import { APP_STATE_PREFIX } from "./appReturn";

export interface CalendarTokenRecord {
  refreshToken: string;
}

const tokenKey = (uid: string): string => `token:${uid}`;

export const getTokenRecord = async (
  kv: KVNamespace,
  uid: string,
): Promise<CalendarTokenRecord | null> => {
  const raw = await kv.get(tokenKey(uid));
  return raw ? (JSON.parse(raw) as CalendarTokenRecord) : null;
};

export const setTokenRecord = async (
  kv: KVNamespace,
  uid: string,
  record: CalendarTokenRecord,
): Promise<void> => {
  await kv.put(tokenKey(uid), JSON.stringify(record));
};

export const deleteTokenRecord = async (kv: KVNamespace, uid: string): Promise<void> => {
  await kv.delete(tokenKey(uid));
};

const oauthStateKey = (state: string): string => `oauthState:${state}`;

// OAuth state 토큰의 유효 기간. 사용자가 구글 동의 화면에서 시간을 끌어도
// 충분하도록 10분으로 둔다 — 짧을수록 안전하지만, 너무 짧으면 정상 사용자도
// 실패한다.
const OAUTH_STATE_TTL_SECONDS = 600;

export interface OAuthStateRecord {
  uid: string;
  /** `/oauth/start`를 호출한 클라이언트의 origin. 로컬 개발(localhost)과
   *  프로덕션이 같은 배포된 Worker를 공유하므로, 콜백이 어디로 돌아가야 하는지는
   *  고정된 CLIENT_APP_URL이 아니라 여기서 왕복시킨 값으로 결정해야 한다. */
  returnOrigin?: string;
  /** 앱에서 시작한 플로우면 "app" — 이때는 returnOrigin 없이 고정 딥링크로 돌아간다.
   *  이 필드가 없는 옛 레코드(returnOrigin만 있음)는 web으로 취급한다. */
  target?: "app";
  /** 확인 단계를 쓰는 클라이언트(`/oauth/start?confirm=1`)가 시작한 플로우면 true.
   *  콜백은 토큰을 바로 저장하지 않고 대기 연결로 두고, 로그인한 클라이언트가
   *  `/oauth/confirm`으로 같은 uid임을 증명해야 저장한다(F-1, 2026-12-21).
   *  없으면 옛 클라이언트(앱 1.0.0)용 즉시 저장 — 그 클라이언트가 사라지면 제거한다. */
  requireConfirm?: true;
}

export type OAuthStateTarget = (
  | { kind: "web"; returnOrigin: string }
  | { kind: "app" }
) & { confirm?: boolean };

/**
 * OAuth 플로우 시작 시점에 실제로 인증된 uid와 되돌아갈 origin을 서버 쪽에 짧게
 * 보관하고, 이를 가리키는 무작위 1회용 토큰을 발급한다. 이 토큰이 `/oauth/start`
 * 응답의 `state` 파라미터로 나간다 — `/oauth/callback`은 Authorization 헤더가
 * 없는 리다이렉트 엔드포인트라 uid를 직접 검증할 방법이 없으므로, uid 그 자체가
 * 아니라 이 무작위 토큰만 왕복시켜야 위조를 막을 수 있다.
 */
export const createOAuthState = async (
  kv: KVNamespace,
  uid: string,
  target: OAuthStateTarget,
): Promise<string> => {
  const uuid = crypto.randomUUID();
  const state = target.kind === "app" ? `${APP_STATE_PREFIX}${uuid}` : uuid;
  const record: OAuthStateRecord =
    target.kind === "app" ? { uid, target: "app" } : { uid, returnOrigin: target.returnOrigin };
  if (target.confirm) record.requireConfirm = true;
  await kv.put(oauthStateKey(state), JSON.stringify(record), { expirationTtl: OAUTH_STATE_TTL_SECONDS });
  return state;
};

/** state 토큰으로 원래 uid·returnOrigin을 조회하고 즉시 삭제한다(재사용 방지).
 *  없거나 이미 소비됐거나 만료됐으면 null. */
export const consumeOAuthState = async (
  kv: KVNamespace,
  state: string,
): Promise<OAuthStateRecord | null> => {
  const raw = await kv.get(oauthStateKey(state));
  if (!raw) return null;
  await kv.delete(oauthStateKey(state));
  return JSON.parse(raw) as OAuthStateRecord;
};

const pendingConnectionKey = (code: string): string => `oauthPending:${code}`;

// 콜백에서 확인까지의 유효 기간. 콜백 직후 클라이언트가 곧바로 확인하므로 state와 같은 10분이면 넉넉하다.
const PENDING_CONNECTION_TTL_SECONDS = 600;

export interface PendingConnectionRecord {
  uid: string;
  refreshToken: string;
}

/**
 * 구글 동의까지 끝났지만 아직 "누가 동의했는지" 확인되지 않은 연결. 동의 링크는 만든
 * 사람이 아닌 다른 사람이 승인할 수 있어(F-1) 콜백에서 바로 token:uid에 쓰지 않는다.
 * 무작위 1회용 코드는 동의한 브라우저(또는 앱)로만 돌아가므로, 링크를 만든 공격자는
 * 이 코드를 알 수 없다. 코드를 받은 클라이언트가 로그인 토큰과 함께 확인해야 저장된다.
 */
export const createPendingConnection = async (
  kv: KVNamespace,
  uid: string,
  refreshToken: string,
): Promise<string> => {
  const code = crypto.randomUUID();
  const record: PendingConnectionRecord = { uid, refreshToken };
  await kv.put(pendingConnectionKey(code), JSON.stringify(record), {
    expirationTtl: PENDING_CONNECTION_TTL_SECONDS,
  });
  return code;
};

/** 확인 코드로 대기 연결을 꺼내고 즉시 삭제한다(재사용·재시도 방지). 없거나 만료됐으면 null. */
export const consumePendingConnection = async (
  kv: KVNamespace,
  code: string,
): Promise<PendingConnectionRecord | null> => {
  const raw = await kv.get(pendingConnectionKey(code));
  if (!raw) return null;
  await kv.delete(pendingConnectionKey(code));
  return JSON.parse(raw) as PendingConnectionRecord;
};
