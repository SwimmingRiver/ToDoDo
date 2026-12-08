/**
 * feedback-proxy/src/googleAuth.ts의 복제본(네 번째 복제본, 계획상 복사 허용).
 * 공유 패키지화는 별도 기술부채로 처리한다.
 */
export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
// cloud-platform은 Firestore와 Identity Toolkit(커스텀 클레임) 둘 다 포함한다.
export const GOOGLE_SCOPES = "https://www.googleapis.com/auth/cloud-platform";
/** 만료 이 시간 전부터는 새 토큰을 받는다(지표 수집 도중 만료 방지). */
const REFRESH_MARGIN_MS = 5 * 60_000;

export const parseServiceAccount = (json: string): ServiceAccount => {
  // JSON.parse 오류 메시지엔 입력 조각이 인용될 수 있어(비밀키 노출) 고정 메시지로 바꾼다.
  let data: Partial<ServiceAccount>;
  try {
    data = JSON.parse(json) as Partial<ServiceAccount>;
  } catch {
    throw new Error("서비스 계정 JSON을 읽을 수 없음");
  }
  if (!data || typeof data !== "object" || typeof data.client_email !== "string" || typeof data.private_key !== "string") {
    throw new Error("GOOGLE_SERVICE_ACCOUNT에 client_email/private_key가 없습니다");
  }
  return { client_email: data.client_email, private_key: data.private_key };
};

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const encodeJson = (value: unknown): string => base64Url(new TextEncoder().encode(JSON.stringify(value)));

const pemToDer = (pem: string): Uint8Array => {
  const b64 = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

export const signServiceAccountJwt = async (
  sa: ServiceAccount,
  nowSec: number,
  scope: string = GOOGLE_SCOPES,
): Promise<string> => {
  const header = encodeJson({ alg: "RS256", typ: "JWT" });
  const payload = encodeJson({
    iss: sa.client_email,
    scope,
    aud: TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  });
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
};

/** 액세스 토큰을 인스턴스 메모리에 캐시한다. 크론 Worker는 실행(invocation)마다 새로 만들어 쓴다. */
export class GoogleTokenProvider {
  private cached: { token: string; expiresAt: number } | null = null;

  constructor(
    private readonly sa: ServiceAccount,
    // 전역 fetch를 그대로 기본값으로 담으면 this.fetchFn(...) 호출 시 this가 인스턴스가 되어
    // Workers가 "Illegal invocation"을 던진다. 감싸서 전역 fetch로 호출되게 한다.
    private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init),
    private readonly now: () => number = Date.now,
    // Play용 계정은 androidpublisher 스코프를 넘긴다. 기본값은 기존 호출자 동작 그대로.
    private readonly scope: string = GOOGLE_SCOPES,
  ) {}

  async getToken(): Promise<string> {
    if (this.cached && this.cached.expiresAt - REFRESH_MARGIN_MS > this.now()) {
      return this.cached.token;
    }
    const assertion = await signServiceAccountJwt(this.sa, Math.floor(this.now() / 1000), this.scope);
    const res = await this.fetchFn(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
    });
    if (!res.ok) throw new Error(`Google 토큰 교환 실패: ${res.status}`);
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.cached = { token: data.access_token, expiresAt: this.now() + data.expires_in * 1000 };
    return data.access_token;
  }
}
