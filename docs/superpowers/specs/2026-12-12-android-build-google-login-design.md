# 안드로이드 빌드 띄우기 + 구글 로그인 설계 (안드로이드 작업 1번)

- 작성: 2026-12-12
- 상태: 사용자 승인

## 배경: 안드로이드 작업 전체 순서

App Store 출시(12-28) 이후 할 일이 비는 시점에 Play 출시를 준비한다. 12-12 사용자와 합의한 묶음과 순서:

| # | 작업 | 담당 | 비고 |
|---|---|---|---|
| 0 | D-U-N-S 신청 → Play **조직** 계정 가입 | 사용자 | 조직 계정은 개인 계정의 "테스터 12명·14일 비공개 테스트" 요건 대상이 아님(공식 문서는 개인 계정만 명시). D-U-N-S 발급 최대 30일, 그동안 1~4 병행 |
| 1 | 안드로이드 빌드 + 구글 로그인 | 같이 | **이 문서** |
| 2 | Apple 웹 로그인 | 개발 | 방식 확정: Worker가 Apple form_post 콜백을 받아 `tododo://`로 302, 앱이 `signInWithCredential(idToken, rawNonce)`. 인증 코드로 안드로이드 탈퇴 시 Apple 해지도 가능. 별도 설계 문서 |
| 3 | 안드로이드 푸시 | 개발 | 앱 iOS 조건 해제, `reminder-proxy` PLATFORMS에 android, Android 13 권한·채널 |
| 4 | 기기 점검·수정 | 개발 | 키보드(edge-to-edge), 하드웨어 뒤로 가기, 작은 폰·폴더블(Android 16 큰 화면 세로 고정 무시), 캘린더 딥링크 |
| 5 | Play 결제 설정·실측 | 같이 | 상품·offer `monthly`, RTDN, 구매→갱신→해지→탈퇴 자동 해지, PAUSED 문구 |
| 6 | 출시 준비 | 같이 | `eas.json` submit android, 스토어 등록정보, 데이터 보안, 체험 "신규 고객만", Play 앱 서명 키 SHA-1 |

확인 기기: 사용자 소유 안드로이드 실기기. 에뮬레이터는 설치하지 않는다(디스크). 폴더블·태블릿 확인 방법은 4번에서 정한다.

## 목적

안드로이드 실기기에 개발 빌드를 설치하고 구글 로그인 → 목록 → 할 일 추가까지 동작시킨다. 2~4번 작업을 기기에서 확인할 기반이다.

## 현재 상태

- `app.json`: `android.package` = `com.swimmingriver.tododo`, 적응형 아이콘 있음. `googleServicesFile` 없음.
- `mobile/google-services.json` 없음. Firebase 프로젝트(`tododo-83576`)에 안드로이드 앱 미등록으로 추정 — 등록 전 `firebase apps:list`로 확인.
- `src/auth/googleSignIn.ts`: `webClientId`만 쓰는 플랫폼 공통 코드 → **코드 수정 불필요**.
- `eas.json` `development-device`: `development`(developmentClient, internal) 상속, iOS만 `simulator: false` 지정.
- 안드로이드 EAS 빌드·서명 키 없음.

## 접근 방식

| 방식 | 판단 |
|---|---|
| **EAS 클라우드 빌드 + 실기기 (채택)** | 로컬 Android SDK 불필요(디스크), iOS와 같은 경로 |
| 로컬 `expo run:android` | Android SDK 수 GB 필요 — 개인 Mac 디스크 부족으로 제외 |
| 에뮬레이터 | 실기기가 있어 불필요, 5~7GB |

## 설계

1. **Firebase 안드로이드 앱 등록**: `firebase apps:create android --package-name com.swimmingriver.tododo` → `firebase apps:sdkconfig android <appId>`로 `mobile/google-services.json` 생성. 파일은 커밋(iOS plist와 동일, API 키는 비밀값 아님). `app.json` `android.googleServicesFile: "./google-services.json"` 추가.
2. **서명 키·SHA-1**: 첫 빌드는 키 생성 질문이 있어 사용자가 `! eas build --platform android --profile development-device`로 실행. 이후 `eas credentials`(또는 빌드 로그)에서 SHA-1을 확인해 `firebase apps:android:sha:create <appId> <sha1>`로 등록 → 안드로이드 OAuth 클라이언트 생성 확인. SHA-1 추가 후 `google-services.json`을 다시 받아 갱신(oauth_client 항목 포함 여부 확인).
3. **빌드 형식**: 개발 프로필이 안드로이드에서 APK로 나오는지 확인하고, 아니면 `development` 프로필에 `"android": { "buildType": "apk" }` 추가.
4. **설치·확인**: EAS 설치 링크로 APK 설치 → Metro(`npx expo start --dev-client`) 연결 → 구글 로그인 → 목록 → 할 일 추가. 발견한 안드로이드 UI 문제는 기록만 하고 4번에서 처리.

## 범위 밖

- Play 앱 서명 키 SHA-1(Play 계정 후 6번), 푸시(3번), Apple 로그인(2번), UI 수정(4번).
- `@react-native-firebase/messaging`이 `google-services.json` 추가로 안드로이드에서 초기화되기 시작하지만, 푸시 코드 경로는 `Platform.OS === "ios"` 조건으로 막혀 있어 3번 전까지 동작 변화 없음 — 빌드 후 크래시 없는지만 확인.

## 주의

- EAS 무료 플랜 빌드 횟수 제한: 안드로이드 빌드 사용 횟수를 진행 중 사용자에게 알린다.
- 빌드 키 생성·`eas credentials`처럼 대화형인 명령은 사용자 터미널(`!` 프리픽스)에서 실행.
- 빌드 성공 판단은 EAS 로그가 아니라 기기에서 로그인 성공으로 한다.

## 기기 확인 결과 (2026-12-12)

EAS 빌드 `19dabe50`(development-device, APK, versionCode 1), 사용자 안드로이드 실기기, Metro LAN 연결(`http://<Mac IP>:8081` 직접 입력).

- 앱 시작: 크래시 없음(`@react-native-firebase/messaging` 첫 초기화 포함).
- 구글 로그인 성공 — SHA-1은 빌드 시작 후 등록했지만 재빌드 없이 동작(검증이 서버 쪽 SHA-1 대조이므로).
- 목록 표시, 할 일 추가·완료 정상.
- 첫 실행은 번들 다운로드(4016 모듈, 16초) 때문에 스플래시가 길게 보임 — 개발 빌드 한정.
- Metro 경고 2건(동작 영향 없음, 기존): `packages/core` reminders require cycle, "App Start Span could not be finished. `Sentry.wrap` was called before `Sentry.init`".
- 사용자 보고상 눈에 띄는 UI 문제 없음. 키보드·뒤로 가기·작은 화면 정밀 점검은 4번 작업에서.

연결 팁: dev client 시작 화면에서 "Fetch development servers"보다 "Enter URL manually"가 확실하다.
