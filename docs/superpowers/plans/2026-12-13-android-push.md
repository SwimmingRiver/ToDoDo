# 안드로이드 서버 푸시 마감 알림 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 안드로이드 기기도 iOS처럼 서버 푸시로 마감 알림을 받는다.

**Architecture:** reminder-proxy가 `android` 토큰을 받고 FCM 메시지에 android 블록을 붙인다. 이 변경을 먼저 운영에 배포한다. 앱은 안드로이드 권한을 `expo-notifications`로 읽고 요청하며, 권한을 요청하기 전에 "reminders" 채널을 만든다. iOS 전용 분기 3곳을 없애고, 알림 아이콘·채널은 `app.json` 플러그인으로 설정한다.

**Tech Stack:** Cloudflare Worker(vitest), Expo 57 / RN 0.86(jest), @react-native-firebase/messaging 27, expo-notifications 57.0.23

**Spec:** `docs/superpowers/specs/2026-12-13-android-push-design.md`

## Global Constraints

- 채널 id `"reminders"`, 이름 `"마감 알림"`, 중요도 `AndroidImportance.HIGH`.
- FCM android 블록:
  - `ttl: "<ttlSeconds>s"`
  - `priority: "high"`
  - `notification: { channel_id: "reminders", sound: "default" }`
- iOS 권한 경로(RNFirebase `hasPermission` / `requestPermission`)는 바꾸지 않는다.
- 브랜치 두 개로 나눈다.
  - Worker: `feat/android-push-worker` (Task 1). 먼저 PR을 열고 릴리스해 운영에 배포한다.
  - 앱: `feat/android-push` (Task 2~4).
  - 둘 다 fetch 후 `origin/develop`에서 만든다.
- 커밋 훅 우회 금지. 모바일 테스트는 `TZ=America/New_York`로도 통과해야 한다.
- `server/`, `docker-compose.yml`은 수정 금지.

## Review Focus

1. **안드로이드 12 이하**: 알림이 설치 시 허용 상태라 안내 없이 바로 토큰을 등록해야 한다. 이때도 "reminders" 채널이 있어야 FCM이 그 채널로 띄운다. → Task 2 "안드로이드 동기화는 등록 전에 채널을 만든다".
2. **안드로이드 13 이상에서 거절**: denied로 보이고, 알림 화면에 설정 열기 버튼이 떠야 한다. 버튼 문구에 "iOS"가 남으면 안 된다. → Task 3 NotificationsScreen 테스트.
3. **허용 뒤 시스템 설정에서 끔**: 동기화는 등록하지 않는다. 로그아웃 해제는 권한과 무관하게 토큰을 지운다(기존 동작). → Task 2 "denied면 등록하지 않는다".
4. **채널 생성 실패**: 동기화가 던지고 호출부가 `reportError`로 보고한다(기존 경로). 앱이 멈추면 안 된다. → Task 2 테스트.
5. **app.json defaultChannel과 코드 채널 id가 어긋남**: 백그라운드 알림이 "기타" 채널로 간다. → Task 4 테스트.

---

### Task 1: reminder-proxy가 안드로이드 토큰을 받고 android 블록을 보낸다

**Files:**
- Modify: `reminder-proxy/src/router.ts:5` (PLATFORMS)
- Modify: `reminder-proxy/src/fcm.ts` (sendPush 메시지)
- Test: `reminder-proxy/src/__tests__/router.test.ts`, `reminder-proxy/src/__tests__/fcm.test.ts`

**Interfaces:**
- Produces: `POST /push-tokens`가 `{ platform: "android" }`를 받는다. 앱 Task 2가 이 동작에 기대어 등록한다.

- [ ] **Step 1: 테스트를 실패하게 바꾼다**
  - `router.test.ts`: "rejects android"를 "registers android token"으로 바꾼다. 기대값은 `res.status` 2xx(ios 테스트와 같은 값), `registerToken`을 `("u1", "t", "android")`로 호출. 잘못된 본문 목록에서 `{ token: "tok", platform: "android" }`를 빼고 `{ token: "tok", platform: "windows" }`를 넣는다.
  - `fcm.test.ts`: 기존 apns 테스트 옆에 추가한다.
    ```ts
    it("includes android block with ttl, high priority and reminders channel", async () => {
      // ttlSeconds: 600
      expect(sent.android).toEqual({
        ttl: "600s",
        priority: "high",
        notification: { channel_id: "reminders", sound: "default" },
      });
    });
    ```
- [ ] **Step 2:** `cd reminder-proxy && npx vitest run` → 두 테스트 FAIL
- [ ] **Step 3:** 구현한다.
  - PLATFORMS에 `"android"`를 추가한다.
  - sendPush 메시지에 android 블록을 추가한다.
  - 기존 주석 "웹·iOS 모두"를 "웹·iOS·안드로이드"로 고친다.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit` → 모두 PASS
- [ ] **Step 5:** 커밋 `feat(reminder-proxy): 안드로이드 푸시 토큰·발송`

### Task 2: 안드로이드 권한·채널 (pushClient)

**Files:**
- Create: `mobile/src/reminders/push/notificationChannel.ts`
- Modify: `mobile/src/reminders/push/pushClient.ts` (`getPushPermission`, `enablePushOnThisDevice`, `syncPushTokenRaw`)
- Test: `mobile/src/reminders/__tests__/pushClient.test.ts`
  - 이 파일에서 `expo-notifications`를 목으로 둔다: `getPermissionsAsync`, `requestPermissionsAsync`, `setNotificationChannelAsync`, `AndroidImportance: { HIGH: 4 }`.

**Interfaces:**
- Produces:
  - `REMINDER_CHANNEL_ID = "reminders"`
  - `ensureReminderChannel(): Promise<void>`: 안드로이드가 아니면 아무것도 하지 않는다.
  - 기존 `getPushPermission(): Promise<PushPermission>`, `enablePushOnThisDevice(uid)`의 시그니처는 그대로 둔다.

- [ ] **Step 1:** 실패 테스트를 쓴다. 모두 `describe("안드로이드")` 안에 넣고 `jest.replaceProperty(Platform, "OS", "android")`를 쓴다.
  - `it.each([["granted","granted"],["undetermined","undetermined"],["denied","denied"]])` "안드로이드 권한 %s → %s"
    - `getPermissionsAsync`가 `{ status }`를 돌려줄 때 `getPushPermission()`이 기대값을 돌려준다.
    - RNFirebase `hasPermission`은 호출하지 않는다.
  - "안드로이드 권한 요청은 reminders 채널을 먼저 만들고 expo-notifications로 묻는다"
    - `setNotificationChannelAsync`가 `("reminders", expect.objectContaining({ name: "마감 알림", importance: 4 }))`로 불린다.
    - 그 호출 순서가 `requestPermissionsAsync`보다 앞선다(invocationCallOrder).
    - RNFirebase `requestPermission`은 호출하지 않는다.
    - granted면 `mockRegister`가 `("test-fcm-token", "android")`로 불린다.
  - "안드로이드 동기화는 등록 전에 채널을 만든다(12 이하는 설치 시 허용)"
    - `getPermissionsAsync`가 granted일 때 `syncPushToken("u1")` 뒤 채널 생성과 등록이 모두 일어난다.
  - "안드로이드 denied면 등록하지 않는다"
  - "안드로이드 채널 생성이 실패하면 syncPushToken이 던지고 등록하지 않는다"
- [ ] **Step 2:** `cd mobile && npx jest src/reminders/__tests__/pushClient.test.ts` → 새 테스트 FAIL. 기존 iOS 테스트는 PASS.
- [ ] **Step 3:** 구현한다.
  - `notificationChannel.ts`를 만든다.
  - pushClient의 안드로이드 분기:
    - `getPushPermission`은 `Notifications.getPermissionsAsync()`의 `status`를 위 매핑으로 바꾼다.
    - `enablePushOnThisDevice`는 `ensureReminderChannel()` → `requestPermissionsAsync()` 순서로 부른다.
    - `syncPushTokenRaw`는 권한이 granted면 `getToken` 전에 `ensureReminderChannel()`을 부른다.
- [ ] **Step 4:** 위 테스트 파일 PASS. 이어서 `TZ=America/New_York npx jest && npx tsc --noEmit` 전체 PASS.
- [ ] **Step 5:** 커밋 `feat(mobile): 안드로이드 알림 권한·채널`

### Task 3: iOS 전용 분기 제거

**Files:**
- Modify:
  - `mobile/src/navigation/RootNavigator.tsx:209` (`Platform.OS === "ios" &&`)
  - `mobile/src/screens/NotificationsScreen.tsx:48,60,147` (devicePushSupported, 주석, 버튼 문구)
  - `mobile/src/reminders/components/ReminderPromptProvider.tsx:61-62`
  - `mobile/src/reminders/hooks/usePushTokenSync.ts:20` 주석
- Test: `RootNavigator.test.tsx:236`, `NotificationsScreen.test.tsx:132`, `ReminderPromptProvider.test.tsx:171`
  - 세 Android 테스트를 새 동작으로 바꾼다.

**Interfaces:**
- Consumes: Task 2의 `getPushPermission`. 화면과 안내는 플랫폼을 묻지 않고 이 함수만 쓴다.

- [ ] **Step 1:** 세 테스트를 새 기대로 바꾼다.
  - RootNavigator: "Android에서도 기기 푸시 훅을 켠다". `onTokenRefresh`·`onMessage`·`onNotificationOpenedApp` 구독이 호출된다.
  - NotificationsScreen: "Android에서도 권한을 읽어 푸시 상태를 보여 주고, 거절이면 '설정 열기' 버튼을 낸다". 버튼 문구는 `"설정 열기"`이고 `Linking.openSettings`를 부른다. 같은 파일의 iOS 테스트는 기존 `"iOS 설정 열기"`를 유지한다.
  - ReminderPromptProvider: "Android에서도 권한이 undetermined면 안내를 띄운다". 같은 Alert 제목 "마감 알림".
- [ ] **Step 2:** 세 파일 jest → FAIL
- [ ] **Step 3:** 분기를 없앤다.
  - 거절 버튼 문구: `Platform.OS === "ios" ? "iOS 설정 열기" : "설정 열기"`.
  - 주석: "iOS 전용/messaging 미구성" 문장을 지우고, 안드로이드 권한은 expo-notifications로 읽는다는 사실을 적는다. usePushTokenSync 주석 "iOS 설정 앱"은 "설정 앱"으로 고친다.
- [ ] **Step 4:** 전체 jest(TZ 포함)와 tsc PASS.
- [ ] **Step 5:** 커밋 `feat(mobile): 안드로이드에서도 기기 푸시 켜기`

### Task 4: 알림 아이콘·기본 채널(app.json)

**Files:**
- Modify: `mobile/app.json` plugins의 `"expo-notifications"`를 다음으로 바꾼다.
  ```json
  ["expo-notifications", { "icon": "./assets/android-icon-monochrome.png", "color": "#0F6E56", "defaultChannel": "reminders" }]
  ```
- Test: `mobile/src/reminders/__tests__/notificationConfig.test.ts` (새 파일)

- [ ] **Step 1:** 실패 테스트 "app.json expo-notifications 기본 채널이 코드 채널 id와 같고 아이콘 파일이 있다"를 쓴다.
  - `app.json`을 require해 플러그인 옵션을 찾는다.
  - `defaultChannel === REMINDER_CHANNEL_ID`.
  - `icon` 경로 파일이 존재한다(`fs.existsSync`).
  - `color === colors.brand.strong`.
- [ ] **Step 2:** FAIL 확인
- [ ] **Step 3:** app.json을 수정한다.
- [ ] **Step 4:** 전체 jest·tsc PASS. `npx expo config --type prebuild`가 오류 없이 끝나는지도 본다(파일 생성 없음).
- [ ] **Step 5:** 커밋 `feat(mobile): 안드로이드 알림 아이콘·기본 채널`

### Task 5: 배포·실기기 확인(사용자와 함께)

- [ ] Worker PR을 열고 develop 병합 → 릴리스 PR → main 병합(사용자). CI 배포 후 운영 `/push-tokens` 동작 확인.
- [ ] EAS 안드로이드 개발 빌드 1회. 네이티브 설정이 바뀌어서 필요하다. 사용자 동의 후 진행한다.
- [ ] 실기기 확인:
  - 권한 안내 → 허용
  - 앱 밖 수신(도도 아이콘, "마감 알림" 채널)
  - 앱 안 배너
  - 알림 탭 → 상세(백그라운드·종료 상태)
  - 로그아웃 후 수신 안 됨
  - iOS 회귀
- [ ] 결과를 설계 문서에 기록한 뒤 앱 PR을 연다.
