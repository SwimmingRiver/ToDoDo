// Sign in with Apple REST API용 client_secret(ES256 JWT). 서명 방식은 billing-proxy의 App Store 토큰과 같다.
// 설계: docs/superpowers/specs/2026-12-13-android-apple-revoke-worker-design.md

export interface AppleClientSecretConfig {
  teamId: string;
  keyId: string;
  servicesId: string;
  privateKeyPem: string;
}

const TTL_SEC = 300;

const b64url = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const pemToDer = (pem: string): Uint8Array => {
  const base64 = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
};

export const createAppleClientSecret = async (cfg: AppleClientSecretConfig, now: Date = new Date()): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(cfg.privateKeyPem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const iat = Math.floor(now.getTime() / 1000);
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ alg: "ES256", kid: cfg.keyId })));
  const payload = b64url(
    enc.encode(
      JSON.stringify({ iss: cfg.teamId, iat, exp: iat + TTL_SEC, aud: "https://appleid.apple.com", sub: cfg.servicesId }),
    ),
  );
  // WebCrypto ECDSA 서명은 이미 JWS가 요구하는 raw r||s 형식이다(DER 변환 불필요).
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
};
