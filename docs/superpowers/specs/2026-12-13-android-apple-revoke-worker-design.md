# 안드로이드 Apple 해지: Worker 직접 해지 (C안) 설계

- 날짜: 2026-12-13
- 상위 설계: `2026-12-12-android-apple-login-design.md` (안드로이드 작업 2번)
- 상태: 사용자 승인(12-13)

## 왜

안드로이드 Apple 웹 로그인의 해지용 code는 Worker 주소(`/apple/callback`)로 발급된다. 지금 앱은 이 code를 Firebase Identity Toolkit `revokeToken`에 넘기고, Firebase가 자기 주소(`https://tododo-83576.firebaseapp.com/__/auth/handler`)를 redirect_uri로 대서 교환한다. 12-13 실기기에서 Apple이 다음과 같이 거절했다.

```
invalid_grant: redirect_uri mismatch. The code was not issued to https://tododo-83576.firebaseapp.com/__/auth/handler
```

Firebase를 거치면 구조적으로 해결할 수 없다. 결정 A(해지 실패 시 Sentry 보고 후 탈퇴 계속) 덕분에 탈퇴는 되지만, Apple 계정에는 ToDoDo 연결이 남는다. 해지는 플랫폼과 무관하게 해야 한다(사용자 결정, 12-13). "안드로이드는 해지 건너뛰기"안은 기각했다.

## 목표 / 비목표

- 목표: 안드로이드 탈퇴 때 Apple 연결이 실제로 해지된다(Apple 설정의 "Apple로 로그인" 목록에서 사라짐).
- 비목표: iOS 해지 경로 변경(네이티브 code + Identity Toolkit, 11-23 실기 확인). 웹 해지 경로 변경.
- 반목표: 키·code·토큰을 로그에 남기거나 저장하는 것.

## 접근

| 안 | 판단 |
|---|---|
| Firebase revokeToken 유지 | redirect_uri 불일치로 항상 실패(실측) |
| 안드로이드는 해지 건너뛰기 | 사용자 기각: 해지는 플랫폼과 무관하게 필요 |
| **Worker가 같은 redirect_uri로 직접 교환·해지 (채택)** | code를 받은 주소와 교환 주소가 같아 Apple이 받아들인다. 서버에 Apple 키 하나가 필요하다 |

## 설계

### Worker: `POST /apple/revoke` (calendar-proxy)

- 인증: `Authorization: Bearer <Firebase ID 토큰>`, `verifyFirebaseIdToken`(다른 경로와 동일). 실패하면 401.
- 본문: JSON `{ "code": string }`. 없거나 형식이 틀리면 400.
- CORS 없음(앱 전용, `/apple/callback`과 같다).
- `client_secret`: ES256 JWT.
  - 헤더: `{ alg: "ES256", kid: APPLE_SIGNIN_KEY_ID }`
  - 클레임: `iss: APPLE_TEAM_ID`, `iat`, `exp: iat + 300`, `aud: "https://appleid.apple.com"`, `sub: APPLE_SERVICES_ID`
  - 서명은 billing-proxy App Store 토큰과 같은 WebCrypto 방식이다(PKCS#8 PEM → ECDSA P-256).
- 교환: `POST https://appleid.apple.com/auth/token`(form)
  - 필드: `client_id=APPLE_SERVICES_ID`, `client_secret`, `code`, `grant_type=authorization_code`, `redirect_uri=<요청 origin>/apple/callback`
  - redirect_uri는 code를 받은 Worker 자신의 주소다.
- 해지: `POST https://appleid.apple.com/auth/revoke`(form)
  - 필드: `client_id`, `client_secret`, `token=<refresh_token, 없으면 access_token>`, `token_type_hint`(refresh_token 또는 access_token)
- 응답:
  - 성공: 204
  - Apple 교환 거절(4xx): 400 `{ error: "<Apple error 코드>" }`
  - 그 밖의 Apple 실패: 502 `{ error }`
  - 오류 코드만 담는다. 키·code·토큰은 로그·응답에 넣지 않는다.
- 저장 없음(무상태).

### Worker 설정

- 시크릿: `APPLE_SIGNIN_PRIVATE_KEY`(`AuthKey_297J85DF7L.p8` 내용). 사용자가 직접 `wrangler secret put`으로 넣는다.
- vars(공개값, `wrangler.toml`):
  - `APPLE_SIGNIN_KEY_ID = "297J85DF7L"`
  - `APPLE_TEAM_ID = "ATUZ7USX9P"`
  - `APPLE_SERVICES_ID = "com.swimmingriver.tododo.web"`
- 원칙 변경: 상위 설계의 "서버에 Apple 키 저장 안 함"을 "해지용 Sign in with Apple 키 하나만 calendar-proxy 시크릿에 둔다"로 바꾼다.

### 앱

- 안드로이드 `revokeAppleSignIn`: 웹 흐름 code를 받아 `${EXPO_PUBLIC_CALENDAR_PROXY_URL}/apple/revoke`에 `{ code }`와 Firebase ID 토큰으로 보낸다. 2xx가 아니면 던진다.
- iOS는 그대로다.
- 결정 A(안드로이드 해지 실패 → Sentry 보고 후 탈퇴 계속)는 안전장치로 유지한다.

### 배포 순서

1. Worker PR
2. develop → main 릴리스
3. 시크릿 등록(사용자)
4. 안드로이드 실기기 확인(Apple 목록에서 사라짐)
5. 앱 PR(`feat/android-apple-login`)

## 테스트

- Worker(vitest):
  - 인증 실패 401, code 없음 400
  - client_secret JWT의 헤더·클레임과 서명 검증(테스트용 P-256 키)
  - token 요청 필드(redirect_uri가 요청 origin의 `/apple/callback`)
  - refresh_token으로 revoke, refresh_token이 없으면 access_token으로 revoke
  - Apple 거절 400·502
  - 라우팅(GET 404, CORS 없음)
- 앱(jest): 안드로이드 해지 요청이 Worker 주소·Bearer·`{code}`로 나가는지, Identity Toolkit은 부르지 않는지, iOS 경로 불변.
