# 안드로이드 Apple 로그인 설계 (안드로이드 작업 2번)

- 작성: 2026-12-12
- 상태: 사용자 승인(방식·세부), 빌더 점검 반영(12-12)
- 선행: `2026-10-25-sign-in-with-apple-design.md`(웹·iOS Apple 로그인), `2026-12-12-android-build-google-login-design.md`(안드로이드 작업 순서 0~6, 1번 PR #307)

## 목적과 이유

웹이나 iPhone에서 Apple로 가입한 사용자가 안드로이드 앱에서 자기 계정에 들어갈 수 없다. 로그인 화면의 Apple 버튼이 iOS 전용이기 때문이다(`mobile/src/auth/appleSignIn.ts`의 `isAppleSignInAvailable`). Play 출시 전에 막아야 하는 결함이다.

**성공 기준**

- 안드로이드 앱에서 Apple로 로그인하면 웹·iOS와 같은 uid로 들어간다(같은 데이터).
- 안드로이드에서 Apple로 새로 가입할 수 있고, 첫 가입 때 이름이 한국어 순서로 저장된다(기존 `formatAppleDisplayName`).
- Apple 사용자가 안드로이드에서 탈퇴하면 Apple 연결도 해지된다(iOS와 동일).
  - **12-13 결정 A (코드 리뷰 후):** 안드로이드 해지는 시도만 한다. 창을 닫으면 탈퇴를 멈추고, 그 밖의 실패는 Sentry(`auth`)에 보고한 뒤 탈퇴를 계속한다. 웹 흐름 code는 Worker 주소(redirect_uri)로 발급되는데 Firebase가 자기 주소로 교환하면 Apple이 `invalid_grant`로 거절할 수 있기 때문이다. 해지 실패의 대가는 Apple 설정 목록에 남는 것뿐이지만, 탈퇴가 막히면 피해가 더 크다. iOS는 기존대로 실패하면 멈춘다. 실기기에서 해지가 늘 실패하면 C안(Worker가 .p8로 직접 해지)을 검토한다.
  - 안드로이드 Apple 버튼은 `EXPO_PUBLIC_CALENDAR_PROXY_URL`이 비면 숨긴다. 취소가 아닌 웹 흐름 오류는 Sentry(`auth`)에 보고한다.
- 사용자가 Apple 창을 닫으면 오류 없이 조용히 취소된다.
- iOS·웹 동작은 바뀌지 않는다.

## 비목표

- Apple 외 로그인 수단 추가, 로그인 화면 디자인 개편.
- Android 푸시·기기 점검(3·4번 작업).
- 대리 이메일 사용자 계정 병합(기존 설계와 동일하게 범위 밖).

## 반목표 (동작해도 실패로 보는 것)

- Worker가 토큰을 저장하거나 로그에 남기는 것.
- 콜백이 임의 주소로 리다이렉트할 수 있는 것(오픈 리다이렉트).
- 앱이 시작하지 않은 로그인 결과(위조 POST)로 로그인되는 것.

## 접근 방식

| 방식 | 판단 |
|---|---|
| **A. Worker 중계 (채택)** | Apple은 이름·이메일 scope를 요청하면 결과를 https 주소로 `form_post`만 한다. 이를 받는 무상태 Worker 경로를 두고 `tododo://apple`로 302. 캘린더 연동이 쓰는 "인앱 브라우저 → Worker → 딥링크 복귀" 구조와 같다. 인증 코드도 함께 받아 탈퇴 해지까지 해결 |
| B. 웹 페이지 경유 | 앱이 웹 로그인 페이지를 열고 Firebase 웹 로그인 뒤 세션을 넘김. 세션 이전에 관리자 키로 커스텀 토큰을 발급하는 서버 코드가 새로 필요 → 보안 부담만 커서 기각 |
| C. `@invertase/react-native-apple-authentication` | 안드로이드 지원하지만 https 콜백 서버는 똑같이 필요. 의존성만 늘어 기각 |

사용자 결정(12-12): A.

## 흐름

```
앱  rawNonce = randomUUID, state = randomUUID
    authUrl = https://appleid.apple.com/auth/authorize?
              client_id=com.swimmingriver.tododo.web
              redirect_uri=<CALENDAR_PROXY_URL>/apple/callback
              response_type=code id_token
              response_mode=form_post
              scope=name email          (탈퇴 재인증 때는 scope 없이)
              state=<state>
              nonce=SHA256(rawNonce)
    WebBrowser.openAuthSessionAsync(authUrl, "tododo://apple")
Apple → POST <CALENDAR_PROXY_URL>/apple/callback  (x-www-form-urlencoded:
         id_token, code, state, [user = {"name":{"firstName","lastName"},"email"}] | error)
Worker → 302 Location: tododo://apple?<파라미터>
앱  result.type === "success" → URL 파싱 → state 대조
    → signInWithCredential(OAuthProvider("apple.com").credential({ idToken, rawNonce }))
    → 이름이 왔으면 formatAppleDisplayName → updateProfile (iOS와 같은 규칙)
```

## 결정 사항

### Worker (`calendar-proxy`)

- 경로: `POST /apple/callback`. 기존 `/oauth/callback`처럼 브라우저 내비게이션이라 CORS를 붙이지 않는다. 다른 메서드는 기존 404 처리.
- **이 Worker에 두는 이유**: 앱 딥링크 복귀(`src/appReturn.ts`)와 OAuth 콜백 패턴이 이미 있고, 새 Worker는 배포·CI·도메인 설정을 새로 깔아야 한다. 이름이 calendar라 어색한 점은 파일 머리 주석과 이 문서로 보완한다(사용자 확인 12-12).
- 무상태: KV·시크릿·외부 호출 없음. 받은 값을 검증 없이 그대로 넘긴다(토큰 검증은 Firebase가 한다).
- 넘기는 값: `id_token`, `code`, `state`, `error`(있으면), `user` JSON에서 뽑은 `givenName`·`familyName`(있으면). `user.email`은 넘기지 않는다(id_token에 있음).
- 리다이렉트 대상은 고정 `tododo://apple` 하나 → 오픈 리다이렉트 아님. `Location`은 `appReturn.ts`처럼 직접 설정한다(`Response.redirect`의 비 http 스킴 동작이 런타임마다 다름).
- 로그 금지: 본문·쿼리를 `console.*`로 남기지 않는다. 형식 오류(본문 파싱 실패 등)는 `tododo://apple?error=invalid_request`로 돌려 앱이 일반 실패로 처리하게 한다.
- 파일: `src/handlers/appleCallback.ts`(신규), `src/appReturn.ts`에 `APPLE_RETURN_URL` 추가, `src/index.ts` 라우트 1줄, 테스트 `src/__tests__/appleCallback.test.ts`.

### 앱 (`mobile`)

- `src/auth/appleSignIn.ts`
  - `isAppleSignInAvailable`: iOS는 기존대로, 안드로이드는 `true`.
  - `signInWithApple`: 플랫폼 분기. iOS는 기존 네이티브 경로 그대로, 안드로이드는 위 흐름(`signInWithAppleWeb`).
  - `needsAppleRevoke`: 플랫폼 조건 제거(Apple 사용자면 true).
  - `revokeAppleSignIn`: iOS는 기존(네이티브 코드 + `X-Ios-Bundle-Identifier`). 안드로이드는 웹 흐름으로 scope 없이 다시 인증해 `code`를 받고, **번들 ID 헤더 없이** Identity Toolkit `v2/accounts:revokeToken`(tokenType `CODE`)을 부른다 — 헤더가 없으면 Firebase가 웹 Services ID로 코드를 교환하는데, 이 코드는 Services ID로 발급된 것이라 맞는다(11-23 실기 기록의 역).
  - 파일 머리의 "Android Apple 로그인은 범위 밖" 주석 갱신.
- 웹 흐름 모듈 `src/auth/appleWebAuth.ts`(신규): authUrl 만들기, 콜백 URL 파싱·state 대조, 결과를 `{ idToken, code, givenName, familyName }`으로 돌려준다. 순수 함수 부분(URL 생성·파싱)은 단위 테스트.
- 상수: Services ID `com.swimmingriver.tododo.web`(비밀 아님, 코드 상수), 콜백 주소는 `EXPO_PUBLIC_CALENDAR_PROXY_URL` + `/apple/callback`(새 환경변수 없음).
- 오류 매핑: 브라우저 `cancel`/`dismiss`, Apple `error=user_cancelled_authorize` → 기존 `isUserCancelledSignIn`이 취소로 인식하는 코드로 던진다(로그인 화면은 조용히 무시, 탈퇴는 기존 취소 처리). state 불일치·`id_token` 없음·그 밖의 `error` → 일반 실패.
- 로그인 화면(`src/screens/LoginScreen.tsx`): 안드로이드는 네이티브 Apple 버튼이 없어 직접 그린 버튼. 검정 바탕, 흰 Apple 로고(SVG, `react-native-svg` 이미 있음), 문구 "Apple로 로그인", 구글 버튼과 같은 크기. 로딩 중 비활성. 이메일 가리기 안내 한 줄·연결 안내·오류 문구는 기존 공통 로직 그대로.
- 계정 화면 탈퇴 안내(`APPLE_SIGN_IN_NOTICE`)는 `needsAppleRevoke`를 따르므로 안드로이드에도 자동으로 뜬다.

### 사용자 작업 (Apple Developer)

- Services ID `com.swimmingriver.tododo.web` → Sign in with Apple 설정에 도메인 `tododo-calendar-proxy.swimmingr-79b.workers.dev`와 Return URL `https://tododo-calendar-proxy.swimmingr-79b.workers.dev/apple/callback` 추가. 기존 두 도메인(`tododo-app.com`, `tododo-83576.firebaseapp.com`)은 그대로.

## 보안

- **state**: 앱이 만든 값과 다르면 버린다 → 위조 POST로 남의 계정에 로그인시키는 공격 차단.
- **nonce**: id_token에 SHA256(rawNonce)가 박히고 Firebase가 rawNonce로 대조 → `tododo://`를 가로챈 다른 앱은 rawNonce가 없어 토큰을 못 쓴다.
- **code 노출**: 딥링크로 넘어가는 `code`는 Services ID의 client secret 없이는 교환 불가(교환은 Firebase가 한다), 5분 만료·1회용.
- Worker는 저장·로그를 하지 않는다.

## 위험과 확인 순서

1. **안드로이드 딥링크 복귀 미검증** — 먼저 Worker 변경 없이 확인한다: 안드로이드 개발 빌드에서 기존 **캘린더 연동 연결**을 실행해 `openAuthSessionAsync`가 `tododo://calendar`로 닫히며 `success`를 돌려주는지 본다(같은 메커니즘). 안 되면 Apple 흐름 설계 전에 `Linking` 이벤트 수신 방식으로 바꾼다.
2. **콜백 주소와 실측 순서** — EAS preview·production 환경 모두 `EXPO_PUBLIC_CALENDAR_PROXY_URL` = `https://tododo-calendar-proxy.swimmingr-79b.workers.dev`(12-12 `eas env:list` 확인). 그래서 Apple에 등록하는 Return URL은 이 주소 하나다. Apple은 `redirect_uri`를 등록 주소와 정확히 대조하므로 프리뷰 Worker 버전(다른 호스트)으로는 실제 Apple 로그인을 확인할 수 없다 → **Worker 경로를 먼저 운영 배포**(develop → main 릴리스, CI 자동 배포)하고, 그 뒤 실기기에서 실제 Apple 로그인을 확인한다. 이 경로는 무상태이고 아직 부르는 앱이 없어 먼저 배포해도 영향이 없다. 앱 변경은 실측 통과 후 병합. (내 결정)
3. **workers.dev 도메인 등록**: Apple이 Return URL로 받는지 사용자 등록 때 확인. 거절되면 자체 도메인 하위(예: `auth.tododo-app.com`)를 Worker 커스텀 도메인으로 붙이고 이 문서를 고친다.
4. **Apple 창이 떠 있는 동안 안드로이드가 앱을 종료한 경우**: `state`·`rawNonce`가 메모리에만 있어 결과를 받을 수 없다. 앱이 새로 뜨면 `tododo://apple?...` 링크는 처리하는 곳이 없어 무시되고 로그인 화면이 그대로 보인다 → **"다시 시도"로 받아들인다**(내 결정). 이유: 드문 상황이고, 처리하려면 state·nonce 영구 저장과 앱 시작 시 딥링크 처리가 추가로 필요하다. 대가: 첫 가입에서 이 일이 생기면 Apple이 이름을 다시 주지 않아 이름 없이 가입된다(이니셜 아바타로 표시, 계정 화면에서 바꿀 방법은 현재 없음).
5. **웹 Apple 로그인 공개 시점**: 웹 Apple 로그인은 2026-12-28 자동 공개. 안드로이드는 Play 출시(그 이후)에 나가므로 별도 게이트를 두지 않는다.

## 테스트

- Worker(vitest): 정상 POST → 302와 `Location` 파라미터, `user` JSON 있을 때 이름 전달, `error` 전달, 본문 깨짐 → `error=invalid_request`, GET → 404, 응답에 CORS 헤더 없음, `Location` 스킴이 항상 `tododo://apple`.
- 앱(jest): authUrl 파라미터(scope 유무, nonce가 해시인지), 콜백 파싱, state 불일치 거절, 취소 매핑, 안드로이드 `isAppleSignInAvailable` true, `needsAppleRevoke` 플랫폼 무관, 안드로이드 해지 요청에 번들 ID 헤더 없음·iOS는 있음, iOS 경로 기존 테스트 유지.
- 실기기(Worker 운영 배포 후): 기존 Apple 계정 로그인(같은 데이터), 새 Apple 가입(이름 순서), 창 닫기 취소, 탈퇴 시 Apple 해지(iPhone 설정의 "Apple로 로그인" 목록에서 사라짐).

## 빌더에게 맡기는 것

- 콜백 URL 파싱 구현 방식, SVG 로고 경로 데이터 출처(Apple 공식 마크 가이드 준수), 버튼 스타일 세부 값(기존 구글 버튼 스타일 재사용).

## 실기기 확인 기록

- 2026-12-13 안드로이드 실기기(운영 Worker): Apple 버튼 표시, 창 닫기 취소(무표시 복귀), 기존 Apple 계정 로그인(같은 데이터) 통과. POST→302 딥링크 복귀 정상(리뷰 우려 3번 발생 안 함).
- 피드백: Apple을 눌러도 구글 버튼에 "로그인 중..."이 떠 혼동 → 누른 버튼에만 표시하도록 수정.
- 테스트 Apple ID로 새 가입·탈퇴는 됐지만 Apple 목록에 ToDoDo가 남음: Firebase revokeToken이 `redirect_uri mismatch`(invalid_grant)로 거절(리뷰 우려 1번 실측). 해지는 플랫폼 무관하게 필요(사용자 결정) → C안 채택: `2026-12-13-android-apple-revoke-worker-design.md`. 안드로이드 해지는 Worker `/apple/revoke`를 부른다.
- 2026-12-13 C안 운영 배포(#310·#311) 후 실기기: 테스트 Apple ID로 가입·탈퇴 → Apple "Apple로 로그인" 목록에서 ToDoDo 사라짐 확인.
- 남은 확인: iOS 회귀(앱 PR Test plan).
