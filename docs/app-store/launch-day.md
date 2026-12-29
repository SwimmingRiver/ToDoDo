# 출시일(12-28) 체크리스트

12-28 00:00 KST에 네 가지가 동시에 일어난다: 약관·처리방침 4판 시행, 웹 Apple 로그인 공개, 랜딩 App Store 링크 노출, iOS 1.0.0 출시(수동). 그날 할 일과 확인할 일이 메모리·문서 여러 곳에 흩어져 있어 한 장으로 모았다. 순서대로 내려가면 된다.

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
- [ ] **디스콰이엇 제품 등록 승인 확인**: 12-22에 신청했고 12-25 현재 승인 대기 중이다. 12-27 저녁까지 승인이 없으면 긱뉴스를 12-29에 먼저 올리고, 디스콰이엇은 승인된 다음 날 아침에 올린다(12-25 결정). *(사용자)*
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

- [ ] **00:00 KST가 지난 뒤** App Store Connect에서 1.0.0을 열고 "이 버전 출시"를 누른다. 0시부터 랜딩에 App Store 링크가 보이므로, 늦게 누를수록 링크가 "이용할 수 없음" 페이지로 가는 시간이 길어진다. *(사용자)*
- [ ] 상태가 "판매 준비됨"(Ready for Distribution)으로 바뀌는지 본다. App Store 검색에 뜨기까지는 몇 분에서 하루가 걸릴 수 있으니 아침에 다시 본다.
- [ ] 프로모션 텍스트를 `listing-ko.md`의 "출시 기간 문구"("새로 나왔어요! …")로 바꾼다. 심사 없이 바로 반영된다. 1월 중순쯤 기본 문구로 되돌린다. *(사용자)*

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

- [ ] dry-run 개수 확인. **백필 대상이 0개면 `--apply`는 생략**한다(12-09 기준 0개, 12-27까지 웹 체험을 시작한 사람이 있을 때만 생긴다). 1개 이상이면 `--apply`. 시크릿 대조 기록이 없다고 멈추면 시크릿 값을 다시 확인한 뒤 `--apply --secret-confirmed`. 대상이 0개여도 `--secret-confirmed` 없이 `--apply`를 붙이면 시크릿 확인에서 먼저 멈춘다(쓰기는 없음). *(사용자)*
- [ ] 끝나면 **로컬 키 파일만** 지운다. **GCP IAM의 키는 폐기하지 않는다** — stats-proxy가 같은 키로 매일 00:10 크론을 돌린다. 키를 교체해야 할 때는 새 키를 `pbpaste | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT`(stats-proxy README)로 먼저 등록하고 다음 크론 성공을 본 뒤 옛 키를 폐기한다. *(사용자)*

### 3-2. 자동 전환 확인 *(Claude, Playwright + 사용자 Safari)*

- [ ] `/terms`·`/privacy`·`/refund` 4판 (§1 표 첫 줄)
- [ ] 로그인 화면 Apple 버튼 (Chrome, Safari 첫 클릭 팝업)
- [ ] 랜딩 히어로 App Store 링크, 가격 섹션 안내 3줄
- [ ] 랜딩 App Store 링크 클릭 → 실제 앱 페이지가 열림(출시 반영 후)

### 3-3. 앱 스모크

- [ ] App Store에서 "ToDoDo"를 검색해 설치한다. TestFlight 빌드는 먼저 지우고 깐다. *(사용자 실기기)*
  - Google 로그인, Apple 로그인(Apple로 새로 가입되는지)
  - 할 일 추가·완료, 오늘·캘린더·통계 탭
  - 프리미엄 화면에 월 4,900원과 7일 체험 문구가 보이는지
- [ ] Sentry 웹·앱(`tododo-mobile`) 새 오류 확인 *(Claude)*

## 4. 첫 운영 결제 확인

지금까지 앱 결제는 TestFlight **샌드박스**로만 확인했다. 운영 결제는 Apple 운영 API(`api.storekit.itunes.apple.com`)를 타므로 출시 후 첫 결제에서 따로 확인해야 한다(`billing-proxy/src/apple/serverApi.ts`).

- [ ] 실제 계정으로 체험을 시작하거나(무료) 첫 실사용자 결제를 기다린다.
- [ ] Firestore `entitlements/{uid}`의 `sources.apple`을 본다.
  - `environment`가 `"Production"`
  - `premiumUntil`이 체험 끝 + 3일 유예
  - 앱을 다시 열지 않아도 `lastNotificationUUID`가 채워지면 App Store 서버 알림(운영 URL)까지 확인된 것이다.
- [ ] 값이 이상하면 `cd billing-proxy && npx wrangler tail tododo-billing-proxy`를 켜고 다시 시도한다. Sentry에서 billing-proxy 401·500도 본다.
- [ ] 직접 체험을 시작했다면 확인 뒤 **기기의 설정 → Apple 계정 → 구독**에서 해지해 실결제를 막는다.

## 5. 출시 후 (당일~며칠)

- [ ] **1.1.0 (11) 심사 제출**: ASC에서 1.1.0 버전을 만들고 빌드 11(EAS 002c138d)을 고른다. (10)에 "놓친 일을 오늘로 옮기기"(#356)와 캘린더 알림 중복 수정(#349)을 더한 빌드다. 제출 전에 (11)에서 문제가 새로 나오면 빌드 10(EAS 8cd86013)을 대신 고르고, 새로운 기능 문구와 설명에서 "오늘로 옮기기" 줄을 뺀다. 빌드 9(99f74901)는 캘린더 연동 보안 수정(#345)이 빠져 있으니 고르지 않는다. 1.0.1은 따로 내지 않는다(12-14 결정, 1.0.1 수정은 1.1.0에 포함, 1.0.1 (7)은 예비로만 보존). 설명은 `listing-ko.md` 최신본(첫 줄 "해야 할 일, 오늘 안에 끝내기 — ToDoDo")으로 바꾸고, "이 버전의 새로운 기능"에는 `listing-ko.md`의 "1.1.0 새로운 기능 문구"를 넣는다. **스크린샷은 `~/Downloads/tododo-appstore-110/`의 5장(1179×2556)으로 바꾼다.** **키워드 칸은 `listing-ko.md`의 "1.1.0 제출 때 바꿀 키워드"(97자)로 바꾼다.** **부제는 `listing-ko.md`의 "1.1.0 제출 때 바꿀 부제"("계획한 일, 오늘 끝내는 플래너")로 바꾼다.** 데모 계정 정보는 그대로 둔다. TestFlight 점검은 (10)을 12-21에(캘린더 연결·해제, 하위 삭제 시 상위 재계산 포함), (11)을 12-24에 마쳤다. *(사용자)*
- [ ] 홍보 글 게시: 디스콰이엇 12-28(미승인이면 승인된 다음 날 아침), 긱뉴스 12-29. 12-29에는 #365 배포와 랜딩 확인을 먼저 끝내고 긱뉴스 글을 올린다. 캠페인 링크를 아직 만들 수 없으면 일반 App Store 링크로 올린다([launch-post-ko.md](launch-post-ko.md) "유입 추적"). *(사용자)*
- [ ] 메모리·Notion에 출시 기록 *(Claude)*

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

- 12-21(월) 웹 main 릴리스(#339: 목록 개편 1차·오늘로 옮기기·한국어 빠른 입력·알림 문구·랜딩 요금 섹션 줄바꿈 #331). 12-21~23 운영·알림 실수신 확인
- 12-24~12-28 main 동결(긴급 수정만)
- 12-28 이후 앱 1.1.0 (11) 심사 제출(§5)
- 12-29~ 랜딩 첫 화면·공유 카드(#355) main 배포. #338 병합 전에 먼저 한다. 배포 뒤 카톡에 링크를 붙여 새 카드가 나오는지 확인
- #365 배포 확인 직후 웹 UI PR을 이어서 병합한다(12-25 결정): #338(720px 단) → #367(글꼴·용어) → #368(상세 알림 칸·상태 버튼). 세 PR을 합친 화면을 PC·모바일로 확인한 뒤 main에 낸다. #370(구글 일정 250개 제한)도 #365 배포 뒤에 병합한다
- 코드 정리 PR(12-26 점검)도 #365 배포 뒤에 병합한다. 먼저 병합하면 #365에 섞여 함께 배포된다
  - #376 `react-router-dom`·`zod` 보안 패치: main 배포 뒤 AI 플랜을 한 번 생성해 확인한다(ai-proxy도 자동 배포)
  - #377 안 쓰는 웹 코드 삭제: 화면 변화 없음
  - #375 앱 완료 시각 덮어쓰기 수정: 앱 1.2.0용. #372 → #373 → #374 다음에 병합한다. 1.2.0 빌드에서 하위를 끝낸 다음 날 상위를 완료해, 하위의 완료 날짜가 그대로인지 확인한다
- E2E를 `ubuntu-24.04`로 고정하는 PR은 **#365보다 먼저** develop에 병합한다. `ubuntu-latest`가 26.04로 바뀌었는데 Playwright 1.57이 지원하지 않아, 저장된 브라우저 캐시가 지워지면 E2E가 실패하고 main 배포가 막힌다
- UI PR 병합 뒤 정리(시점 미정): 웹·앱에 복사된 `due.ts`·`activeSearch.ts` 등을 `packages/core`로 합치기, Worker 4곳의 `googleAuth.ts` 합치기, 앱 ESLint 추가
- 2027-02-15 Paddle live API 키 만료 전 재발급
- 2027-12-28 trialHistory 만료 문서 삭제 구현
