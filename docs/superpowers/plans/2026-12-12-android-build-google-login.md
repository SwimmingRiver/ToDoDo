# 안드로이드 빌드 + 구글 로그인 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 안드로이드 실기기에 EAS 개발 빌드를 설치해 구글 로그인 → 목록 → 할 일 추가까지 동작시킨다.

**Architecture:** 코드 변경 없음(구글 로그인 코드는 플랫폼 공통). Firebase에 안드로이드 앱을 등록해 `google-services.json`을 받고, EAS 클라우드 빌드가 만든 서명 키의 SHA-1을 Firebase에 등록해 안드로이드 OAuth 클라이언트를 만든다. 설정 정합성은 jest 테스트 하나로 고정한다.

**Tech Stack:** Expo 57 / EAS Build, Firebase CLI, `@react-native-google-signin/google-signin`, jest

**Spec:** `docs/superpowers/specs/2026-12-12-android-build-google-login-design.md`

## Global Constraints

- 안드로이드 패키지명 `com.swimmingriver.tododo`, Firebase 프로젝트 `tododo-83576`.
- `google-services.json`은 `mobile/`에 커밋한다(iOS plist와 동일).
- 대화형 명령(`eas build` 첫 키 생성, `eas credentials`)은 사용자가 `!` 프리픽스로 실행한다.
- 에뮬레이터·로컬 Android SDK 설치 금지(디스크). 빌드는 EAS 클라우드.
- EAS 안드로이드 빌드를 쓸 때마다 사용자에게 횟수를 알린다.
- 커밋 훅 우회(`--no-verify`) 금지. 문서만 바꿔도 훅이 client 전체 테스트를 돌린다.
- 완료 기준은 기기에서 구글 로그인 성공이다(EAS 빌드 성공 아님).

## Review Focus

1. SHA-1 등록 후 `google-services.json`을 다시 받지 않음 → 파일에 안드로이드 oauth_client가 없어 개발 빌드에서 `DEVELOPER_ERROR`(코드 10). Task 2 테스트가 `client_type: 1` 항목을 요구한다.
2. 등록한 SHA-1이 EAS 빌드 키가 아닌 다른 키(로컬 debug 키 등) → 같은 `DEVELOPER_ERROR`. Task 2에서 `eas credentials` 출력값을 그대로 등록하고, 테스트가 `certificate_hash`가 그 값(소문자, 콜론 제거)과 같은지 확인한다.
3. `google-services.json`의 `package_name` 오타 → 빌드는 되지만 Firebase 초기화 실패. Task 1 테스트가 `app.json` 값과 대조한다.
4. `@react-native-firebase/messaging`이 안드로이드에서 처음 초기화됨 → 앱 시작 시 크래시 여부. Task 3 기기 확인 항목에 포함한다.
5. 개발 프로필이 AAB로 빌드됨 → 기기에 바로 설치 불가. Task 1 테스트가 `buildType: "apk"`를 확인한다.

---

### Task 1: Firebase 안드로이드 앱 등록과 설정 파일

**Files:**
- Create: `mobile/google-services.json` (Firebase CLI 출력)
- Modify: `mobile/app.json` (`expo.android`에 `"googleServicesFile": "./google-services.json"`)
- Modify: `mobile/eas.json` (`build.development`에 `"android": { "buildType": "apk" }`)
- Test: `mobile/src/__tests__/androidConfig.test.ts`

**Interfaces:**
- Produces: Firebase 안드로이드 appId(형식 `1:<번호>:android:<해시>`). Task 2가 SHA-1 등록에 쓴다. 계획 진행 기록에 적어 둘 것.

- [ ] **Step 1: 기존 등록 여부 확인**

Run: `cd /Users/river/tododo && firebase apps:list ANDROID --project tododo-83576`
Expected: 목록이 비어 있음. 이미 `com.swimmingriver.tododo`가 있으면 Step 2를 건너뛰고 그 appId를 쓴다.

- [ ] **Step 2: 안드로이드 앱 등록**

Run: `firebase apps:create android "ToDoDo Android" --package-name com.swimmingriver.tododo --project tododo-83576`
Expected: 생성된 appId 출력.

- [ ] **Step 3: 실패하는 테스트 작성** — `mobile/src/__tests__/androidConfig.test.ts`

`jest.requireActual`로 `../../app.json`, `../../eas.json`, `../../google-services.json`을 읽는다(appleSignIn.test.ts와 같은 방식).

```ts
it("app.json이 google-services.json을 가리킨다", () => {
  expect(appJson.expo.android.googleServicesFile).toBe("./google-services.json");
});
it("google-services.json이 이 프로젝트·패키지용이다", () => {
  expect(services.project_info.project_id).toBe("tododo-83576");
  expect(services.client.map((c) => c.client_info.android_client_info.package_name))
    .toContain(appJson.expo.android.package);
});
it("개발 빌드는 기기에 바로 설치할 수 있는 APK다", () => {
  expect(easJson.build.development.android.buildType).toBe("apk");
});
```

- [ ] **Step 4: 테스트 실패 확인**

Run: `cd /Users/river/tododo/mobile && npx jest src/__tests__/androidConfig.test.ts`
Expected: FAIL (`google-services.json` 모듈을 찾지 못함).

- [ ] **Step 5: 설정 파일 받기와 반영**

Run: `firebase apps:sdkconfig android <appId> --project tododo-83576 -o mobile/google-services.json`
그 뒤 `app.json`·`eas.json`을 Files 항목대로 수정.

- [ ] **Step 6: 테스트 통과 확인**

Run: `npx jest src/__tests__/androidConfig.test.ts && npx tsc --noEmit`
Expected: PASS, 타입 오류 없음.

- [ ] **Step 7: Commit**

```bash
git add mobile/google-services.json mobile/app.json mobile/eas.json mobile/src/__tests__/androidConfig.test.ts
git commit -m "chore(mobile): Firebase 안드로이드 앱 설정과 개발 빌드 APK"
```

### Task 2: 첫 EAS 안드로이드 빌드와 SHA-1 등록

**Files:**
- Modify: `mobile/google-services.json` (SHA-1 등록 후 재생성)
- Modify: `mobile/src/__tests__/androidConfig.test.ts`

**Interfaces:**
- Consumes: Task 1의 appId.
- Produces: EAS 안드로이드 빌드 설치 링크(Task 3), 등록된 SHA-1 값.

- [ ] **Step 1: 사용자에게 빌드 요청** — 사용자가 직접 실행: `! cd mobile && eas build --platform android --profile development-device`. 키 생성 질문엔 "Generate new keystore" 선택. 빌드 1회 사용을 알린다.
Expected: 빌드 성공, 설치 링크(APK) 출력.

- [ ] **Step 2: SHA-1 확인** — 사용자가 `! cd mobile && eas credentials --platform android` 실행 → 해당 프로필 keystore의 SHA1 Fingerprint를 읽어 준다.

- [ ] **Step 3: 실패하는 테스트 추가** — androidConfig.test.ts에:

```ts
// 값은 Step 2의 SHA-1을 소문자·콜론 제거한 문자열
const EAS_DEV_SHA1 = "<sha1>";
it("EAS 서명 키로 만든 안드로이드 OAuth 클라이언트가 있다", () => {
  const android = services.client.find((c) => c.client_info.android_client_info.package_name === appJson.expo.android.package);
  expect(android.oauth_client).toContainEqual(
    expect.objectContaining({ client_type: 1, android_info: expect.objectContaining({ certificate_hash: EAS_DEV_SHA1 }) }),
  );
});
```

Run: `npx jest src/__tests__/androidConfig.test.ts` → Expected: FAIL(oauth_client 없음).

- [ ] **Step 4: SHA-1 등록과 설정 파일 재생성**

Run: `firebase apps:android:sha:create <appId> <SHA-1> --project tododo-83576` → `firebase apps:sdkconfig android <appId> --project tododo-83576 -o mobile/google-services.json`
Expected: 새 파일에 `client_type: 1` 항목 생성. 없으면 1~2분 뒤 다시 받는다.

- [ ] **Step 5: 테스트 통과 확인**

Run: `npx jest src/__tests__/androidConfig.test.ts` → Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add mobile/google-services.json mobile/src/__tests__/androidConfig.test.ts
git commit -m "chore(mobile): EAS 안드로이드 서명 키 SHA-1 등록"
```

### Task 3: 기기 설치와 동작 확인

**Files:**
- Modify: `docs/superpowers/specs/2026-12-12-android-build-google-login-design.md` (끝에 "기기 확인 결과" 절 추가)

`google-services.json`은 네이티브 빌드에 들어가므로, Task 2 Step 4에서 파일이 바뀌었다면 **재빌드가 필요한지** 먼저 판단한다: Firebase 안드로이드 구글 로그인은 SHA-1이 서버에 등록돼 있으면 되고, 앱 쪽은 `webClientId`만 쓰므로 Task 2 Step 1 빌드로 확인 가능하다. 로그인에서 코드 10이 나오면 재빌드(빌드 1회 추가, 사용자에게 알림).

- [ ] **Step 1:** 사용자가 설치 링크로 APK 설치, `! cd mobile && npx expo start --dev-client`로 Metro 연결.
- [ ] **Step 2:** 확인 목록 — 앱 시작 시 크래시 없음(messaging 초기화 포함), 구글 로그인 성공, 목록 표시, 할 일 추가·완료. 실패 시 `adb` 없이 Metro 로그와 Sentry로 원인 확인.
- [ ] **Step 3:** 눈에 띈 안드로이드 UI 문제(키보드, 뒤로 가기, 레이아웃)를 설계 문서 "기기 확인 결과" 절에 목록으로 기록(수정은 4번 작업).
- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-12-android-build-google-login-design.md
git commit -m "docs: 안드로이드 첫 기기 확인 결과"
```
