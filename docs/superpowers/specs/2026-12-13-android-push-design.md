# 안드로이드 서버 푸시 마감 알림 설계

2026-12-13. 안드로이드/Play 작업 3번(전체 순서는 `2026-12-12-android-build-google-login-design.md` "배경").
기존 iOS 설계: `2026-11-23-mobile-push-reminders-design.md`.

## 왜

iOS는 서버 푸시로 마감 알림을 받지만 안드로이드는 못 받는다. 알림 기록과 기본값 화면은 보이는데 알림만 오지 않는다.
Play 출시 전에 iOS와 같은 기능으로 맞춘다. 4번(기기 점검)은 이 기능이 들어간 상태에서 한다.

## 목표 / 비목표

- 목표: 안드로이드 기기에서 마감 알림을 받는다(앱 밖에서는 시스템 알림, 앱 안에서는 기존 배너). 알림을 누르면 그 할 일을 연다.
  권한 안내, 알림 화면, 로그아웃 해제는 iOS와 같은 흐름으로 동작한다.
- 목표: 미뤄 둔 정리 두 가지.
  - 로그아웃·탈퇴 실패 복구 경로가 안드로이드 토큰을 재등록하면 Worker가 400으로 거절해 Sentry 노이즈가 생긴다. Worker가 받게 되면 사라진다.
  - "iOS 전용" 낡은 주석 3곳.
- 비목표: 로컬 예약 알림. 웹·iOS와 서버 기록이 갈라진다.
- 비목표: 알림 문구·기본값 변경. 안드로이드 전용 설정 화면.

## 접근

- **채택 — 기존 서버 푸시(FCM)에 안드로이드를 추가한다.** Worker, 기록, 토큰 해제 큐를 그대로 쓴다.
- 기각 — 기기 로컬 예약 알림. 웹·iOS 기록과 갈라지고, 할 일이 바뀔 때마다 기기에서 다시 예약해야 한다.

## 결정

1. **Worker(reminder-proxy)**
   - 토큰 등록 플랫폼에 `android`를 허용한다(`router.ts` PLATFORMS).
   - FCM 메시지에 `android` 블록을 넣는다.
     - `ttl`: 기존 `ttlSeconds`를 `"<n>s"` 형식으로.
     - `priority`: `"high"`. 도즈 모드에서도 제때 온다.
     - `notification.channel_id`: `"reminders"`.
     - `sound`: `"default"`.
   - 앱보다 먼저 운영에 배포한다(develop → main 릴리스, CI 자동 배포). 받는 쪽이 먼저 준비돼 있어야 한다. 아직 보내는 안드로이드 기기가 없으니 먼저 배포해도 영향이 없다.
2. **권한(앱)**
   - RNFirebase의 안드로이드 `requestPermission`은 묻지 않고 1(허용)을 돌려준다(라이브러리 코드 확인). 안드로이드 13 이상은 POST_NOTIFICATIONS를 직접 물어야 한다.
   - 그래서 **안드로이드는 `expo-notifications`의 `getPermissionsAsync` / `requestPermissionsAsync`**를 쓴다. iOS는 기존 RNFirebase 그대로 둔다.
   - 상태 매핑:
     - `granted` → granted
     - `undetermined` → undetermined. 기존 앱 내 안내("마감 ○○에 알려드릴까요?")가 그대로 뜬다.
     - 그 밖 → denied
   - 실기기에서 Expo가 처음 상태를 undetermined로 돌려주는지 확인한다.
   - 안드로이드 13은 채널이 있어야 권한 창이 뜬다. 그래서 권한 요청 전에 `"reminders"` 채널(이름 "마감 알림", 중요도 HIGH)을 만든다.
3. **iOS 전용 분기 제거**: `RootNavigator`(DevicePushSync), `NotificationsScreen`(devicePushSupported), `ReminderPromptProvider`. 주석도 함께 고친다.
4. **알림 모양**: `app.json`의 `expo-notifications` 플러그인에 다음을 넣는다.
   - `icon`: `./assets/android-icon-monochrome.png`. 투명 배경 단색이라 그대로 쓴다.
   - `color`: 브랜드 색.
   - `defaultChannel`: `"reminders"`.

   네이티브 설정이라 **EAS 안드로이드 개발 빌드를 1회 새로 한다.**
5. 알림 탭 이동(`onNotificationOpenedApp` / `getInitialNotification`)과 포그라운드 배너(`onMessage`)는 RNFirebase가 안드로이드에서도 같은 API를 준다. 코드는 바꾸지 않고 실기기에서 확인한다.

## 빌더 몫

- 브랜드 색 값은 기존 테마 토큰(`colors.brand.strong`)에서 가져온다.
- 테스트 구성.

## 확인

- Worker: vitest. android 허용, android 블록 필드 확인.
- 앱: jest. 안드로이드 권한 매핑·요청 전 채널 생성, 분기 제거 후 안드로이드에서 동기화·안내·화면 동작 확인.
- 실기기(Worker 운영 배포와 새 빌드 이후):
  - 권한 안내 → 허용
  - 앱 밖 수신(아이콘·채널), 앱 안 배너
  - 알림 탭 → 상세(백그라운드·종료 상태)
  - 로그아웃 후 수신 안 됨
  - iOS 회귀

## 실기기 확인 기록

- 2026-12-13 안드로이드 실기기(EAS 개발 빌드 af5cbbf5, 운영 reminder-proxy #314 배포 후): 권한 안내→허용, 앱 밖 수신, 앱 안 배너, 알림 탭→상세(백그라운드·종료 상태), 로그아웃 후 미수신 통과.
- 같은 알림이 웹→iOS→안드로이드 순서로 1초 넘게 벌어져 도착: 서버가 기기별로 차례로 보내서다 → 동시 발송 별도 PR #316.
- 12-13 사용자 결정: 안드로이드 12 이하는 설치 시 알림 허용이라 안내 없이 로그인 즉시 등록된다 — 안드로이드 관례대로 그대로 둔다(기본 알림 "알림 없음"·시스템 설정으로 끌 수 있음).
- 리뷰 반영: 13+ 첫 상태 denied 보정(canAskAgain), 권한은 있는데 알림이 꺼진 경우 "설정 열기", 기본 채널을 firebase.json으로(매니페스트 충돌), 채널 실패는 보고만, 거절 후 스누즈, 백그라운드 핸들러.
