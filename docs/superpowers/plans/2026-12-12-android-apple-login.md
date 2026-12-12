# 안드로이드 Apple 로그인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 안드로이드 앱에서 Apple 웹 로그인(가입·로그인·탈퇴 시 해지)을 제공한다.

**Architecture:** 앱이 Custom Tab으로 Apple authorize 페이지를 열고, Apple의 `form_post`를 `calendar-proxy`의 무상태 경로 `POST /apple/callback`이 받아 `tododo://apple?…`로 302한다. 앱은 state를 대조하고 `signInWithCredential(idToken, rawNonce)`로 로그인한다. 탈퇴 해지는 scope 없는 같은 흐름으로 받은 `code`를 번들 ID 헤더 없이 Identity Toolkit `revokeToken`에 보낸다.

**Tech Stack:** Cloudflare Workers + vitest(calendar-proxy), Expo 57 RN + jest(mobile), `expo-web-browser`, `expo-crypto`, `react-native-svg`, Firebase JS Auth

**Spec:** `docs/superpowers/specs/2026-12-12-android-apple-login-design.md`

## Global Constraints

- Services ID `com.swimmingriver.tododo.web`, 앱 복귀 주소 `tododo://apple`, Worker 경로 `POST /apple/callback`.
- 콜백 주소 = `process.env.EXPO_PUBLIC_CALENDAR_PROXY_URL + "/apple/callback"`(새 환경변수 없음, 함수 안에서 읽기).
- Worker는 저장·외부 호출·`console.*` 로그를 하지 않는다. `/apple/callback` 응답에 CORS 헤더를 붙이지 않는다.
- 딥링크 쿼리 이름: `id_token`, `code`, `state`, `error`, `given_name`, `family_name`.
- 앱 취소 코드는 기존 `"ERR_REQUEST_CANCELED"`(core `isUserCancelledSignIn`이 이미 인식) — core 변경 없음.
- iOS 경로(네이티브 로그인·번들 ID 헤더 해지)와 웹은 동작이 바뀌지 않는다. 기존 iOS 테스트는 그대로 통과해야 한다.
- 새 네이티브 모듈 없음 → 1번 작업의 dev client(빌드 `19dabe50`)로 확인. 재빌드 금지(필요해 보이면 사용자에게 먼저 알림).
- 사용자 UI 문구는 해요체. 버튼 문구 "Apple로 로그인".
- 커밋 훅 우회 금지. 브랜치는 fetch 후 `origin/develop`에서.
- Task 3의 운영 배포·Apple Developer 등록은 사용자 결정·작업 — 실행자는 거기서 멈추고 요청한다.

## Review Focus

1. Apple POST의 `user` 필드가 깨진 JSON이거나 `name`이 없음 → 로그인은 정상 진행, 이름만 생략. (Task 2 테스트)
2. 한글 이름("강", "수영")·공백이 든 이름 → Worker 인코딩 → 앱 파싱 왕복 후 원래 값 그대로. (Task 2·4 테스트)
3. Apple `error=user_cancelled_authorize` → 오류 문구 없이 조용히 취소. (Task 4 테스트)
4. 딥링크에 `state`가 없거나 다름 → 로그인하지 않고 일반 실패. (Task 4 테스트)
5. 첫 가입에서 이름 저장(`updateProfile`)이 실패 → 로그인은 성공으로 유지. (Task 5 테스트)

---

### Task 1: 안드로이드 딥링크 복귀 확인 (코드 없음, 게이트)

**Files:** 없음(결과는 Task 7에서 설계 문서에 기록, 지금은 ledger에 적는다)

- [ ] **Step 1:** 사용자에게 Metro를 띄워(`cd mobile && npx expo start --dev-client`, 백그라운드) 안드로이드 dev client로 연결하고, 프리미엄 계정으로 **설정 → 구글 캘린더 연결**을 실행해 달라고 요청한다.
- [ ] **Step 2:** Expected: 구글 동의 후 Custom Tab이 닫히고 앱에 "연결됨"이 보인다(`openAuthSessionAsync` → `success`). 결과를 ledger에 기록.
  - 실패(탭이 안 닫힘·`dismiss`로 끝남)면 **멈추고** 사용자에게 보고한다 — 설계의 대안(`Linking` 이벤트 수신)으로 Task 4 설계를 바꿔야 한다.
  - 연결 확인 후 사용자가 원하면 연결 해제.

### Task 2: Worker `POST /apple/callback`

**Files:**
- Create: `calendar-proxy/src/handlers/appleCallback.ts`
- Modify: `calendar-proxy/src/appReturn.ts` (상수·리다이렉트 함수 추가)
- Modify: `calendar-proxy/src/index.ts` (`/oauth/callback` 라우트 옆에 1줄, CORS 없이)
- Test: `calendar-proxy/src/__tests__/appleCallback.test.ts`, `calendar-proxy/src/__tests__/index.test.ts`(라우팅 1건 추가)

**Interfaces:**
- Produces: `APPLE_RETURN_URL = "tododo://apple"`, `appleAppRedirect(params: URLSearchParams): Response`(appReturn.ts), `handleAppleCallback(request: Request): Promise<Response>`.
- 딥링크 계약(Task 4가 소비): 위 Global Constraints의 쿼리 이름. 값이 없는 키는 넣지 않는다. 형식 오류면 `error=invalid_request`만.

- [ ] **Step 1: 실패하는 테스트 작성** — `appleCallback.test.ts`. 요청은 `new Request(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({...}) })`.

```ts
const location = (r: Response) => new URL(r.headers.get("Location")!);
it("id_token·code·state를 tododo://apple로 넘긴다", ...)          // status 302, protocol "tododo:", host "apple", 세 값 일치, given_name 없음
it("user JSON의 이름을 given_name·family_name으로 넘기고 email은 넘기지 않는다", ...)
   // user = JSON.stringify({ name: { firstName: "수영", lastName: "강" }, email: "a@b.c" })
   // searchParams.get("given_name") === "수영", get("family_name") === "강", has("email") false
it("user가 깨진 JSON이면 이름 없이 토큰은 넘긴다", ...)              // user = "{not json" → id_token 있음, given_name 없음
it("Apple error를 그대로 넘긴다", ...)                               // error=user_cancelled_authorize, state=s → 둘 다 전달
it("본문이 form이 아니면 error=invalid_request만 넘긴다", ...)        // Content-Type text/plain, body "x" → 쿼리 키가 error 하나
it("응답에 CORS 헤더가 없다", ...)                                    // Access-Control-Allow-Origin null
```

`index.test.ts`에 추가: `GET /apple/callback` → 404.

- [ ] **Step 2: 실패 확인** — Run: `cd calendar-proxy && npx vitest run src/__tests__/appleCallback.test.ts src/__tests__/index.test.ts` → Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — `request.formData()`로 읽고(실패하면 `invalid_request`), 허용한 키만 새 `URLSearchParams`에 복사, `user`는 `try { JSON.parse }`로 `name.firstName/lastName` 문자열만 추출. `appleAppRedirect`는 `appRedirect`처럼 `Location`을 직접 설정(`${APPLE_RETURN_URL}?${params}`). 핸들러 파일 머리 주석: "안드로이드 Apple 로그인 콜백 — 캘린더와 무관하지만 앱 딥링크 복귀 구조를 공유해 이 Worker에 둔다(설계 2026-12-12)".
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run && npx tsc --noEmit`(calendar-proxy) → Expected: 전체 PASS, 타입 오류 없음.
- [ ] **Step 5: Commit** — `feat(calendar-proxy): 안드로이드 Apple 로그인 콜백 /apple/callback`

### Task 3: Worker 운영 배포와 Apple 등록 (사용자 게이트)

설계 "위험과 확인 순서" 2번: 실제 Apple 로그인은 운영 주소로만 확인된다.

- [ ] **Step 1:** Task 2까지를 별도 PR로 낸다 — 이 브랜치에서 `git switch -c feat/apple-callback-worker` 후 push, `/ship-pr` 절차(develop 대상). 앱 변경(Task 4~)은 원래 브랜치에서 계속한다(Worker 커밋을 공유하므로 Worker PR 병합 후 develop을 머지).
- [ ] **Step 2: 멈추고 사용자에게 요청** — (a) PR 병합과 develop→main 릴리스(CI가 calendar-proxy 자동 배포) 시점 결정, (b) Apple Developer → Identifiers → Services ID `com.swimmingriver.tododo.web` → Sign in with Apple Configure에 도메인 `tododo-calendar-proxy.swimmingr-79b.workers.dev`, Return URL `https://tododo-calendar-proxy.swimmingr-79b.workers.dev/apple/callback` 추가.
- [ ] **Step 3:** 배포 확인 — Run: `curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" -X POST -d "state=t&id_token=x" https://tododo-calendar-proxy.swimmingr-79b.workers.dev/apple/callback` → Expected: `302 tododo://apple?id_token=x&state=t`. Apple이 workers.dev를 거절하면 멈추고 보고(설계 위험 3번).

Task 4~6은 Step 2 응답을 기다리는 동안 진행해도 된다(단위 테스트만으로 끝남). Task 7만 배포 후.

### Task 4: 앱 웹 인증 모듈 `appleWebAuth.ts`

**Files:**
- Create: `mobile/src/auth/appleWebAuth.ts`
- Test: `mobile/src/auth/__tests__/appleWebAuth.test.ts`

**Interfaces:**
- Consumes: Task 2의 딥링크 계약.
- Produces:
  - `APPLE_SERVICES_ID = "com.swimmingriver.tododo.web"`, `APPLE_RETURN_URL = "tododo://apple"`
  - `type AppleWebResult = { idToken: string; code: string | null; givenName: string | null; familyName: string | null }`
  - `buildAppleAuthUrl(p: { redirectUri: string; state: string; hashedNonce: string; withScopes: boolean }): string`
  - `parseAppleCallback(url: string, expectedState: string): AppleWebResult` — 실패 시 `code` 속성을 가진 Error를 던진다: Apple `error=user_cancelled_authorize` → `"ERR_REQUEST_CANCELED"`, state 없음·불일치 → `"apple/state-mismatch"`, 그 밖의 `error` → `"apple/<error 값>"`, `id_token` 없음 → `"apple/no-id-token"`.
  - `authorizeWithAppleWeb(p: { withScopes: boolean }): Promise<AppleWebResult & { rawNonce: string }>` — rawNonce·state를 `Crypto.randomUUID()`로 만들고 SHA-256(hex) 해시를 nonce로 쓴다(iOS `signInWithApple`과 같은 방식). `WebBrowser.openAuthSessionAsync(authUrl, APPLE_RETURN_URL)`; `cancel`/`dismiss` → code `"ERR_REQUEST_CANCELED"`, 그 밖의 비성공 → code `"apple/browser-<type>"`. 콜백 주소 env가 비면 시작 전에 Error.

- [ ] **Step 1: 실패하는 테스트 작성** (`expo-web-browser`·`expo-crypto`는 `jest.mock`, appleSignIn.test.ts 방식)

```ts
it("authUrl: client_id·redirect_uri·response_type·response_mode·state·nonce", ...)
  // new URL(buildAppleAuthUrl({ redirectUri: "https://w.dev/apple/callback", state: "s", hashedNonce: "h", withScopes: true }))
  // origin+pathname "https://appleid.apple.com/auth/authorize", client_id APPLE_SERVICES_ID,
  // response_type "code id_token", response_mode "form_post", scope "name email", state "s", nonce "h"
it("withScopes:false면 scope 파라미터가 없다", ...)
it("콜백을 파싱해 토큰·코드·한글 이름을 돌려준다", ...)
  // "tododo://apple?id_token=t&code=c&state=s&given_name=%EC%88%98%EC%98%81&family_name=%EA%B0%95"
  // → { idToken: "t", code: "c", givenName: "수영", familyName: "강" }
it("이름이 없으면 null", ...)
it("state가 다르거나 없으면 apple/state-mismatch", ...)
it("user_cancelled_authorize는 ERR_REQUEST_CANCELED(isUserCancelledSignIn true)", ...)
it("다른 error는 apple/<error>", ...)           // error=invalid_request → "apple/invalid_request"
it("id_token이 없으면 apple/no-id-token", ...)
it("authorizeWithAppleWeb: 브라우저 cancel·dismiss는 ERR_REQUEST_CANCELED", ...)
it("authorizeWithAppleWeb: nonce는 rawNonce의 해시이고 rawNonce를 함께 돌려준다", ...)
  // digestStringAsync mock이 받은 인자 === 반환 rawNonce, authUrl의 nonce === digest 반환값
it("authorizeWithAppleWeb: 콜백 주소는 EXPO_PUBLIC_CALENDAR_PROXY_URL + /apple/callback", ...)
```

- [ ] **Step 2: 실패 확인** — Run: `cd mobile && npx jest src/auth/__tests__/appleWebAuth.test.ts` → Expected: FAIL(모듈 없음).
- [ ] **Step 3: 구현** — 위 Interfaces대로. `tododo://apple?...`는 `new URL`이 RN에서 커스텀 스킴 쿼리를 다르게 다룰 수 있으므로 `?` 뒤를 `URLSearchParams`로 직접 파싱(캘린더 `readCallbackParams`와 같은 이유).
- [ ] **Step 4: 통과 확인** — Run: `npx jest src/auth && npx tsc --noEmit` → Expected: PASS.
- [ ] **Step 5: Commit** — `feat(mobile): Apple 웹 인증 흐름 모듈`

### Task 5: `appleSignIn.ts` 안드로이드 분기 (로그인·해지)

**Files:**
- Modify: `mobile/src/auth/appleSignIn.ts`
- Test: `mobile/src/auth/__tests__/appleSignIn.test.ts`, `mobile/src/account/__tests__/deleteAccount.test.ts`(안드로이드 Apple 사용자 1건)

**Interfaces:**
- Consumes: Task 4의 `authorizeWithAppleWeb`.
- Produces(시그니처 유지): `isAppleSignInAvailable(): Promise<boolean>`, `signInWithApple(): Promise<UserCredential>`, `needsAppleRevoke(user): boolean`, `revokeAppleSignIn(user): Promise<void>`.

- [ ] **Step 1: 실패하는 테스트 추가** (`Platform.OS`를 `"android"`로 바꾸는 기존 방식 사용, `appleWebAuth`는 `jest.mock`)

```ts
it("안드로이드에서 isAppleSignInAvailable은 true", ...)
it("needsAppleRevoke는 플랫폼과 무관하게 Apple 사용자면 true", ...)   // android + providerData apple.com → true
it("안드로이드 signInWithApple은 웹 흐름 토큰과 rawNonce로 로그인한다", ...)
  // authorizeWithAppleWeb({ withScopes: true }) 호출, OAuthProvider credential에 { idToken, rawNonce }
it("안드로이드 첫 가입이면 이름을 한국어 순서로 저장한다", ...)        // given "수영" family "강" → updateProfile displayName "강수영"
it("안드로이드 이름 저장이 실패해도 로그인 결과를 돌려준다", ...)      // updateProfile reject → resolves
it("안드로이드 해지는 scope 없이 받은 code를 번들 ID 헤더 없이 보낸다", ...)
  // authorizeWithAppleWeb({ withScopes: false }); fetch headers에 X-Ios-Bundle-Identifier 없음, body tokenType "CODE", token === code
it("안드로이드 해지에서 code가 없으면 던진다", ...)
```
기존 iOS 테스트(번들 ID 헤더 포함 등)는 수정 없이 통과해야 한다. `deleteAccount.test.ts`: 안드로이드 Apple 사용자면 `onStep("apple")` 후 해지 호출.

- [ ] **Step 2: 실패 확인** — Run: `npx jest src/auth src/account` → Expected: 새 테스트 FAIL.
- [ ] **Step 3: 구현** — 플랫폼 분기만 추가. 이름 보정은 iOS 코드와 공유하는 내부 함수로 뺀다(같은 `formatAppleDisplayName`·실패 무시 규칙). 해지 fetch는 헤더 객체만 플랫폼별로 다르게. 파일 머리 "Android Apple 로그인은 범위 밖" 주석을 "안드로이드는 웹 흐름(appleWebAuth.ts, 설계 2026-12-12)"으로 고친다.
- [ ] **Step 4: 통과 확인** — Run: `npx jest && npx tsc --noEmit` → Expected: 전체 PASS.
- [ ] **Step 5: Commit** — `feat(mobile): 안드로이드 Apple 로그인·탈퇴 해지`

### Task 6: 로그인 화면 안드로이드 Apple 버튼

**Files:**
- Create: `mobile/src/auth/components/AppleLogo.tsx` (react-native-svg, 흰색, size prop)
- Modify: `mobile/src/screens/LoginScreen.tsx`
- Test: `mobile/src/screens/__tests__/LoginScreen.test.tsx`

**Interfaces:**
- Consumes: Task 5의 `isAppleSignInAvailable`, `signInWithApple`.

- [ ] **Step 1: 실패하는 테스트 추가**

```ts
it("안드로이드에서 Apple 버튼(role button, label 'Apple로 로그인')이 보이고 누르면 signInWithApple을 부른다", ...)
it("안드로이드 Apple 버튼은 로딩 중 비활성", ...)            // accessibilityState.disabled true
it("안드로이드에서도 이메일 가리기 안내(APPLE_HINT)가 보인다", ...)
it("iOS는 기존 네이티브 AppleAuthenticationButton을 쓴다", ...)   // 기존 테스트 유지
```

- [ ] **Step 2: 실패 확인** — Run: `npx jest src/screens/__tests__/LoginScreen.test.tsx` → Expected: 새 테스트 FAIL.
- [ ] **Step 3: 구현** — `Platform.OS === "ios"`면 기존 네이티브 버튼, 아니면 `Pressable`(구글 버튼과 같은 크기·`MIN_TOUCH_TARGET`, 배경 `#000`, 흰 로고 + 흰 문구 "Apple로 로그인", `cornerRadius` 8, 비활성 스타일은 `googleButtonDisabled` 재사용). 로고 path는 Apple 공식 마크(Apple Design Resources) 기준.
- [ ] **Step 4: 통과 확인** — Run: `npx jest && npx tsc --noEmit` → Expected: 전체 PASS.
- [ ] **Step 5: Commit** — `feat(mobile): 안드로이드 로그인 화면 Apple 버튼`

### Task 7: 실기기 확인 (Task 3 배포·등록 후)

**Files:**
- Modify: `docs/superpowers/specs/2026-12-12-android-apple-login-design.md` (끝에 "기기 확인 결과" 절: Task 1 결과 포함)

- [ ] **Step 1:** Metro(백그라운드) + 안드로이드 dev client. 사용자 확인 목록:
  1. 기존 Apple 계정(웹·iOS에서 가입) 로그인 → 같은 할 일이 보임
  2. Apple 창에서 닫기 → 오류 문구 없이 로그인 화면 유지
  3. 테스트용 Apple ID로 새 가입 → 이름이 "성이름" 순서
  4. 3의 계정으로 탈퇴 → Apple 창이 한 번 더 뜨고 탈퇴 완료 → iPhone/appleid.apple.com의 "Apple로 로그인" 목록에서 ToDoDo가 사라짐
  5. iOS 회귀(가능하면): iPhone dev client에서 Apple 로그인 1회
- [ ] **Step 2:** 결과를 설계 문서에 기록. 실패 항목은 systematic-debugging으로 원인 확인 후 해당 Task로 돌아간다.
- [ ] **Step 3: Commit** — `docs: 안드로이드 Apple 로그인 기기 확인 결과`
