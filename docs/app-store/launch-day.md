# 출시일(12-28) 체크리스트

12-28 00:00 KST에 네 가지가 동시에 일어난다: 약관·처리방침 4판 시행, 웹 Apple 로그인 공개, 랜딩 App Store 링크 노출, iOS 1.0.0 출시(수동). 그날 할 일과 확인할 일이 메모리·문서 여러 곳에 흩어져 있어 한 장으로 모았다. 순서대로 내려가면 된다.

> **2026-12-30 현재:** 1.0.0(12-28 00:00)과 1.1.0(12-28 15:53) 모두 공개됐다. 남은 일은 아래와 같고, 자세한 내용은 해당 절에 있다.
>
> - 지금: 프로모션 텍스트 다시 바꾸기(§2), 로컬 키 파일 삭제(§3-1)
> - 2027-01-04: 체험 만료 확인(§4), 긱뉴스 글(§5)
> - 승인되면: 디스콰이엇 글(§0, §5)
> - 첫 주: 지켜볼 것(§6)

- **누가**: App Store Connect 조작, 백필 실행, 실기기 확인은 사용자가 한다. 웹 페이지·로그·Sentry 확인은 Claude 세션이 도울 수 있다. 항목 끝 괄호에 적었다.
- **전제**: 1.0.0 (4)가 심사를 통과해 상태가 **"개발자 출시 대기"(Pending Developer Release)** 다. 아직 심사 중이거나 정보 요청 상태면 이 문서는 승인 뒤로 미룬다.

## 0. 미리 준비 (12-27까지)

- [x] **서비스 계정 키 준비**: 백필에 필요하다(`GOOGLE_APPLICATION_CREDENTIALS`). 역할은 Firebase Admin SDK Administrator Service Agent + Cloud Datastore User. *(12-09 확인: 11-23에 받은 키 파일이 로컬에 남아 있고, **같은 키를 12-08 stats-proxy `GOOGLE_SERVICE_ACCOUNT` 시크릿으로 등록해 운영 중**이다. 그래서 GCP IAM에서 이 키를 폐기하면 통계 크론이 멈춘다 — §3-1 참고)*
- [x] **`TRIAL_HMAC_SECRET` 값 찾아 두기**: billing-proxy 운영 Worker에 등록한 값과 똑같아야 한다. wrangler로 다시 꺼낼 수 없으니 등록 때 보관한 값을 쓴다. *(12-07 값 미보관 확인 → 새 값으로 재등록, macOS 암호 앱 "TRIAL_HMAC_SECRET (tododo-billing-proxy 운영)". **12-28 이후 교체 금지**)*
- [x] **백필 dry-run**: 12-27 이전에 dry-run(쓰기 없음)으로 키·시크릿·권한이 맞는지만 확인한다. `--apply`는 시행 전이면 스크립트가 거부한다. 명령은 §3-1과 같다. *(12-09 완료: entitlements 4개 중 체험 사용 0개 → 백필 대상 0개. 시크릿 대조는 Worker 기록이 12-28부터 생기므로 "확인하지 못했습니다"가 정상)*
- [x] **App Store Connect 상태 확인** *(사용자, 12-24 완료: 아래 세 항목 모두 이상 없음)*
  - 1.0.0 (4)가 "개발자 출시 대기", 구독 2개가 "승인됨" 그대로인지
  - 출시 방식이 **수동**으로 남아 있는지(`checklist.md` §1). 날짜 지정 자동 출시로 바꿨다면 시간대를 다시 본다.
  - 판매 국가가 **대한민국만**인지. 다른 국가에 남은 $2.99 가격은 판매하지 않으므로 그대로 둬도 된다(`checklist.md` §2).
- [x] **데모 계정**(`tododo.demo@gmail.com`): 로그인되는지, 지우거나 프리미엄을 풀지 않았는지 확인한다. 1.1.0 심사와 이후 업데이트 심사에서도 계속 쓴다. *(사용자, 12-24 로그인·프리미엄 유지 확인)*
- [ ] **홍보 준비**: 소개 글, 스크린샷, 올릴 곳. 커뮤니티 글 초안·올릴 곳·추적 방법은 [launch-post-ko.md](launch-post-ko.md). *(사용자)*
- [ ] **디스콰이엇 제품 등록 승인 확인**: 12-22에 신청했고 12-28까지 승인되지 않았다. 승인되면 긱뉴스를 기다리지 않고 다음 날 아침에 올린다. *(사용자)*
- [x] **웹 개편 남은 결정 3건**: 완료 탭 유지 여부, 오늘 구간과 /today 통합, 초록·도도 말투. 12-09 결정 → `docs/superpowers/specs/2026-12-09-web-list-redesign-decisions.md`
- [x] 랜딩 링크·가격 안내 전환 사전 확인 (12-07, Playwright 시계 조작, 데스크톱·모바일 정상). 12-22 릴리스 #352 뒤 운영 사이트에서 약관·처리방침·환불 4판, Apple 로그인 버튼 표시까지 같은 방법으로 다시 확인(버튼을 눌러 보지는 않음)

## 1. 00:00 KST 자동 전환: 배포 없이 바뀌는 것

아래는 코드에 날짜가 박혀 있어 **배포하지 않아도** 서울 시각 12-28 00:00에 바뀐다. 열려 있던 탭은 새로고침해야 보인다. 확인은 §3-2에서 한다.

| 바뀌는 것 | 코드 위치 | 확인할 것 |
|---|---|---|
| 약관·방침 4판 시행 | `client/src/features/legal/config.ts`, `content/index.ts` | `/terms`·`/privacy`·`/refund`의 시행일이 2026년 12월 28일, 변경 이력에 12-28 줄, "4판 변경 예정" 안내가 사라짐 |
| 웹 Apple 로그인 버튼 공개 | `client/src/features/auth/config.ts` `APPLE_LOGIN_OPENS_AT` | 운영 로그인 페이지에 Apple 버튼. **Safari**에서 첫 클릭에 팝업이 열리는지(11-23에 Safari 첫 팝업 차단을 고친 적 있다) |
| 랜딩 App Store 링크·가격 안내 | `client/src/features/landing/config.ts` `APP_STORE_LINK_OPENS_AT`(= Apple 로그인 시각) | 히어로 App Store 링크, 가격 섹션 안내 3줄(웹 체험 / 앱 체험 / 계정당 1회) |
| 탈퇴 시 체험 사용 기록 시작 | `billing-proxy/src/trialHistory.ts` `TRIAL_HISTORY_START` | 바로 확인할 것은 없다. 12-28 이후 첫 탈퇴가 생기면 `trialHistory` 컬렉션에 문서가 생기는지 본다. 첫 만료는 2027-12-28이고, 그 전에 삭제 작업을 만들어야 한다. |

## 2. 00:00 직후: 앱 출시

- [x] **00:00 KST가 지난 뒤** App Store Connect에서 1.0.0을 열고 "이 버전 출시"를 누른다. *(사용자, 12-28 00:00 직후 출시)*
- [x] 상태가 "판매 준비됨"(Ready for Distribution)으로 바뀌는지 본다. *(12-28 00:55쯤 스토어 페이지와 한국 조회 확인)*
- [ ] 프로모션 텍스트를 `listing-ko.md`의 "출시 기간 문구"("새로 나왔어요! …")로 **다시** 바꾼다. 12-28에 1.0.0에서 바꿨지만, 같은 날 1.1.0이 공개되면서 기본 문구("목표 한 줄이면 AI가 …")로 돌아갔다(12-30 스토어 페이지 확인). 프로모션 텍스트는 버전마다 따로라서 새 버전을 낼 때마다 확인한다. 심사 없이 바로 반영되고, 1월 중순쯤 기본 문구로 되돌린다. *(사용자)*

## 3. 12-28 아침

### 3-1. 백필 (가능한 한 빨리)

시행 시각부터 백필까지가 "연결 끊고 바로 탈퇴"로 체험을 다시 받을 수 있는 틈이다.

```bash
cd ~/tododo && git fetch && git switch develop && git pull
(cd packages/core && npm run build)
read -s TRIAL_HMAC_SECRET; export TRIAL_HMAC_SECRET
GOOGLE_APPLICATION_CREDENTIALS=<키 경로> npm run backfill:trial-identities                  # dry-run, 개수 확인
GOOGLE_APPLICATION_CREDENTIALS=<키 경로> npm run backfill:trial-identities -- --apply       # 실제 쓰기
```

- [x] dry-run 개수 확인. **백필 대상이 0개면 `--apply`는 생략**한다. *(12-28 완료: entitlements 3개 중 체험 사용 0개 → `--apply` 생략)*
- [ ] **로컬 키 파일만** 지운다. *(12-30 현재 아직)* **GCP IAM의 키는 폐기하지 않는다** — stats-proxy가 같은 키로 매일 00:10 크론을 돌린다. 키를 교체해야 할 때는 새 키를 `pbpaste | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT`(stats-proxy README)로 먼저 등록하고 다음 크론 성공을 본 뒤 옛 키를 폐기한다. *(사용자)*

### 3-2. 자동 전환 확인 *(Claude, Playwright + 사용자 Safari)*

- [x] `/terms`·`/privacy`·`/refund` 4판 (§1 표 첫 줄) *(12-28 운영 확인)*
- [x] 로그인 화면 Apple 버튼 *(12-28 운영 확인. Safari 첫 클릭 팝업은 이날 따로 확인한 기록이 없다)*
- [x] 랜딩 히어로 App Store 링크, 가격 섹션 안내 3줄 *(12-28 운영 확인)*
- [x] 랜딩 App Store 링크가 가리키는 앱 페이지가 열림 *(12-28)*

### 3-3. 앱 스모크

- [x] App Store에서 "ToDoDo"를 검색해 설치한다. TestFlight 빌드는 먼저 지우고 깐다. *(사용자 실기기, 12-28 1.0.0 설치·Apple 로그인 확인. 12-30 1.1.0 "오늘로 옮기기" 확인)*
  - Google 로그인, Apple 로그인(Apple로 새로 가입되는지)
  - 할 일 추가·완료, 오늘·캘린더·통계 탭
  - 프리미엄 화면에 월 4,900원과 7일 체험 문구가 보이는지
- [x] Sentry 웹·앱(`tododo-mobile`) 새 오류 확인 *(사용자, 12-30)*

## 4. 첫 운영 결제 확인

지금까지 앱 결제는 TestFlight **샌드박스**로만 확인했다. 운영 결제는 Apple 운영 API(`api.storekit.itunes.apple.com`)를 타므로 출시 후 첫 결제에서 따로 확인해야 한다(`billing-proxy/src/apple/serverApi.ts`).

- [x] 실제 계정으로 체험을 시작한다(무료). *(사용자, 12-28)*
- [x] Firestore `entitlements/{uid}`의 `sources.apple`을 본다. *(12-28 확인. `environment` "Production", 서버 알림도 최소 1건 반영)*
  - `environment`가 `"Production"`
  - `premiumUntil`이 체험 끝 + 3일 유예. 해지한 상태(`autoRenew` false)면 유예 없이 체험 끝과 같은 것이 정상이다
  - `lastSignedDate`가 채워졌으면 App Store 서버 알림(운영 URL)이 들어온 것이다. `lastNotificationUUID`는 앱이 다시 검증하면 비워지므로 비어 있어도 알림이 안 온 것은 아니다.
- 값이 이상하면 `cd billing-proxy && npx wrangler tail tododo-billing-proxy`를 켜고 다시 시도한다. Sentry에서 billing-proxy 401·500도 본다.
- [x] 직접 체험을 시작했다면 확인 뒤 **기기의 설정 → Apple 계정 → 구독**에서 해지해 실결제를 막는다. *(12-28 해지 반영 확인)*
- [ ] **2027-01-04 15:22 KST 이후** 체험이 끝나 프리미엄이 풀리는지 본다. *(사용자)*
- [ ] 첫 실제 과금과 운영 갱신 알림을 확인한다(첫 유료 사용자가 생기면).

## 5. 출시 후 (당일~며칠)

- [x] **1.1.0 (11) 심사 제출** *(12-28 제출, 같은 날 15:53 KST 공개. 새로운 기능 문구·부제는 12-30 스토어에서 확인)*. 1.0.1은 따로 내지 않았다(12-14 결정).
- [ ] 홍보 글 게시: 디스콰이엇은 제품 등록이 승인된 다음 날 아침, 긱뉴스는 **2027-01-04(월) 이후**(신규 계정은 1주일 동안 글을 올릴 수 없다). 캠페인 링크를 아직 만들 수 없으면 일반 App Store 링크로 올린다([launch-post-ko.md](launch-post-ko.md) "유입 추적"). *(사용자)*
- [ ] 메모리·Notion에 출시 기록 *(메모리는 완료, Notion은 확인 전)*

## 6. 첫 주에 볼 것

- [ ] Sentry `tododo-mobile`: 운영 첫 이벤트의 스택이 `src/` 경로로 보이는지(소스맵), 시작 중 종료(WatchdogTermination)가 반복되는지
- [ ] 운영 의견함(`/admin/feedback`)과 Discord 알림
- [ ] App Store Connect의 평가·리뷰, 환불 알림(`REFUND`)이 billing-proxy에 들어와 프리미엄이 회수되는지
- [ ] 마감 알림 푸시가 운영 사용자에게 오는지(reminder-proxy 로그)
- [ ] 앱 푸시 도착 지연: TestFlight에서 앱이 웹(Mac Chrome)보다 10초 남짓 늦게 받았다(12-01). 서버(`reminder-proxy/src/alarmRunner.ts`)는 모든 기기에 같은 순간 보내고 APNs는 이미 `apns-priority: 10`이라, 이 정도는 FCM→APNs 전달망 차이로 본다. App Store 설치본에서 **30초 이상 자주 늦거나 안 오면** 조사한다. 웹 벨 메뉴 발송 기록 시각(서버가 보낸 시각)과 iPhone 도착 시각을 비교하면 서버 문제인지 전달망(저전력·집중 모드 포함) 문제인지 갈린다.

## 7. 그대로 둘 것

- **`APPLE_CONSUMPTION_REPLY_ENABLED = "false"`**(`billing-proxy/wrangler.toml`): Apple 환불 요청에 우리 정보를 회신하는 기능이다. 방침에 Apple 정보 제공 고지·동의를 넣은 다음 판에서 켠다. 꺼져 있으면 Apple이 혼자 환불을 판단할 뿐 출시를 막지는 않는다.
- **`TRIAL_HMAC_SECRET`**: 12-28 00:00 이후 교체하면 그 전에 쓴 체험 기록을 찾지 못한다.
- **판매 국가 대한민국만**: 구독 고지 문구가 "월 4,900원" 고정이라 해외 판매는 가격 현지화 뒤에 연다.
- **앱 버전**: 1.1.0 다음 수정은 새 버전(1.2.0 등)으로 만든다. `app.json`의 `version`은 직접 올리고, 빌드 번호는 EAS가 올린다(`docs/mobile-release.md`).

## 출시 앞뒤 일정 (참고)

끝난 것:

- 12-21(월) 웹 main 릴리스 #339, 12-24~12-28 main 동결
- 12-28 앱 1.0.0·1.1.0 공개
- 12-29 웹 배포 3회: #365(랜딩 첫 화면·공유 카드, 구글 캘린더, 처리방침 5판) → #382(#370·#376·#377) → #383(#338·#367·#368 목록·상세 화면)
- 12-30 #387: 처리방침 6판, 앱 1.2.0용 #372~#375·#384·#385(앱에는 1.2.0 빌드부터 적용)

남은 것:

- 2027-01-06 처리방침 5판 시행. 같은 날 구글 캘린더 권한 검증용 영상 촬영과 제출
- 2027-01-20 처리방침 6판 시행. **EAS Update가 든 앱 1.2.0은 이날 이후에 공개한다**
- 앱 1.2.0 TestFlight에서 하위를 끝낸 다음 날 상위를 완료해, 하위의 완료 날짜가 그대로인지 확인(#375)
- 코드 정리(시점 미정): 웹·앱에 복사된 `due.ts`·`activeSearch.ts` 등을 `packages/core`로 합치기, Worker 4곳의 `googleAuth.ts` 합치기, 앱 ESLint 추가
- 2027-02-15 Paddle live API 키 만료 전 재발급
- 2027-12-28 trialHistory 만료 문서 삭제 구현
