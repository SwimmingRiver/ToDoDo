# 안드로이드 Apple 해지 Worker 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 안드로이드 탈퇴 시 Worker가 Apple code를 같은 redirect_uri로 교환·해지한다.

**Architecture:** calendar-proxy에 무상태 `POST /apple/revoke`를 추가한다. 이 경로는 Firebase 인증, ES256 client_secret, Apple `/auth/token`과 `/auth/revoke`를 거친다. 앱의 안드로이드 해지는 Identity Toolkit 대신 이 경로를 부른다.

**Tech Stack:** Cloudflare Workers(WebCrypto), vitest, Expo RN(jest).

**Spec:** `docs/superpowers/specs/2026-12-13-android-apple-revoke-worker-design.md`

## Global Constraints

- 키·code·토큰을 로그·응답·저장소에 남기지 않는다.
- iOS 해지 경로는 바꾸지 않는다.
- Worker 브랜치 `feat/apple-revoke-worker`(develop 기준)와 앱 브랜치 `feat/android-apple-login`을 분리한다.
- 시크릿 입력은 사용자 터미널에서 한다.

## Review Focus

- Apple이 refresh_token 없이 access_token만 줄 때: access_token으로 해지한다.
- Apple 응답 본문이 JSON이 아닐 때: 502이고, 던지지 않는다.
- PEM에 줄바꿈이나 공백이 섞여 있을 때: 정상 import된다.
- 요청 본문이 JSON이 아니거나 code가 빈 문자열일 때: 400이다.

---

### Task 1: Worker `/apple/revoke` (브랜치 feat/apple-revoke-worker)

**Files:**
- Create: `calendar-proxy/src/appleClientSecret.ts`, `calendar-proxy/src/handlers/appleRevoke.ts`, `calendar-proxy/src/__tests__/appleRevoke.test.ts`
- Modify: `calendar-proxy/src/env.ts`, `calendar-proxy/src/index.ts`, `calendar-proxy/wrangler.toml`, `calendar-proxy/src/__tests__/index.test.ts`

**Interfaces:**
- Produces: `POST /apple/revoke`
  - 요청: `Authorization: Bearer <idToken>`, 본문 `{code}`
  - 응답: 성공 204, 실패 401·400·502 `{error}`

- [ ] 실패 테스트 작성. 401, 400(JSON 아님·code 없음), client_secret 헤더·클레임·서명, token 요청 필드, refresh/access 분기, Apple 거절 400·502, 비JSON 502
- [ ] 실행 → FAIL(모듈 없음)
- [ ] `createAppleClientSecret(cfg, now)` 구현
- [ ] `handleAppleRevoke(request, env, fetchFn?)` 구현
- [ ] 라우트·Env·vars 추가
- [ ] vitest·tsc 통과
- [ ] 커밋

### Task 2: 앱 안드로이드 해지 → Worker (브랜치 feat/android-apple-login)

**Files:**
- Modify: `mobile/src/auth/appleSignIn.ts`, `mobile/src/auth/__tests__/appleSignIn.test.ts`, `mobile/src/account/__tests__/deleteAccount.test.ts`

**Interfaces:**
- Consumes: Task 1의 `POST /apple/revoke`

- [ ] 실패 테스트 작성. 안드로이드 해지 요청이 `${EXPO_PUBLIC_CALENDAR_PROXY_URL}/apple/revoke`, Bearer idToken, `{code}`로 나가고 Identity Toolkit은 부르지 않는다. 비2xx이면 던진다. iOS는 그대로다
- [ ] 실행 → FAIL
- [ ] 구현
- [ ] 전체 jest·tsc 통과
- [ ] 커밋
