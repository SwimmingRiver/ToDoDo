# 2026-12-28 출시일 체크리스트

12-28 00:00 KST에 네 가지가 동시에 일어난다: 약관·처리방침 4판 시행, 웹 Apple 로그인 공개, 랜딩 App Store 링크 노출, iOS 1.0.0 출시(수동).
이 중 코드가 시각에 맞춰 자동으로 바꾸는 것(4판, Apple 로그인, 랜딩 링크)과 사람이 해야 하는 것(ASC 출시, 백필, 1.0.1 제출)을 나눠 적었다.

## D-21 ~ D-1: 미리 준비

- [ ] **서비스 계정 키 준비** — 백필에 필요(`GOOGLE_APPLICATION_CREDENTIALS`). 11-23 백필 뒤 키 폐기를 권장했으므로 없으면 새로 발급. 역할: Firebase Admin SDK Administrator Service Agent + Cloud Datastore User. *(사용자)*
- [x] **`TRIAL_HMAC_SECRET` 값 찾아 두기** *(12-07 값 미보관 확인 → 새 값으로 재등록, macOS 암호 앱 "TRIAL_HMAC_SECRET (tododo-billing-proxy 운영)". 12-28 이후 교체 금지)* — billing-proxy 운영 Worker에 등록한 값과 똑같아야 함. wrangler로 다시 꺼낼 수 없으니 등록 때 보관한 값을 확인. 못 찾으면 백필 불가 → 미리 알아야 대책을 세울 수 있음. *(사용자)*
- [ ] **백필 dry-run** — 12-27 이전에 dry-run(쓰기 없음)으로 키·시크릿·권한이 맞는지만 확인. `--apply`는 시행 전이면 스크립트가 거부함. *(사용자, 이 세션 보조)*
- [ ] **데모 계정 로그인 확인** — 1.0.1 심사에 다시 쓰임. *(사용자)*
- [ ] **ASC 상태 확인** — 1.0.0 (4) "개발자 출시 대기 중", 구독 2개 "승인됨" 그대로인지. *(사용자)*
- [ ] **홍보 준비** — 소개 글, 스크린샷, 올릴 곳. *(사용자)*
- [ ] **웹 개편 남은 결정 3건** — 완료 탭 유지 여부, 오늘 구간과 /today 통합, 초록·도도 말투. "12-28 전에 정리"하기로 했던 것. *(사용자 결정)*
- [x] 랜딩 링크·가격 안내 전환 사전 확인 (12-07, Playwright 시계 조작, 데스크톱·모바일 정상)

## 12-28 00:00 직후 (자정)

- [ ] **ASC에서 1.0.0 "이 버전 출시"** — 0시부터 랜딩에 App Store 링크가 보이므로, 늦게 누를수록 링크가 "이용할 수 없음" 페이지로 가는 시간이 길어짐. *(사용자)*
- [ ] 출시 후 App Store에 실제로 노출되기까지 몇 분~몇 시간 걸릴 수 있음. 아침 확인 때 다시 봄.

## 12-28 아침

### 1. 백필 (가능한 한 빨리 — 시행 시각부터 백필까지가 "연결 끊고 바로 탈퇴" 틈)

```bash
cd ~/tododo && git fetch && git switch develop && git pull
(cd packages/core && npm run build)
read -s TRIAL_HMAC_SECRET; export TRIAL_HMAC_SECRET
GOOGLE_APPLICATION_CREDENTIALS=<키 경로> npm run backfill:trial-identities                  # dry-run, 개수 확인
GOOGLE_APPLICATION_CREDENTIALS=<키 경로> npm run backfill:trial-identities -- --apply       # 실제 쓰기
```

- [ ] dry-run 개수 확인 → `--apply`. 시크릿 대조 기록이 없다고 멈추면 시크릿 값을 다시 확인한 뒤 `--apply --secret-confirmed`. *(사용자)*
- [ ] 끝나면 서비스 계정 키 파일 폐기. *(사용자)*

### 2. 자동 전환 확인 *(이 세션, Playwright)*

- [ ] `/terms`·`/privacy`·`/refund` — 시행일 2026년 12월 28일(4판), 변경 이력에 12-28 줄, 예정 공지 문구 사라짐
- [ ] 로그인 화면 — Apple 로그인 버튼 노출
- [ ] 랜딩 — 히어로 App Store 링크, 가격 섹션 안내 3줄(웹 체험 / 앱 체험 / 계정당 1회)
- [ ] 랜딩 App Store 링크 클릭 → 실제 앱 페이지가 열림(출시 반영 후)

### 3. 앱

- [ ] App Store에서 "ToDoDo" 검색·설치, Apple 로그인으로 가입되는지 *(사용자 실기기)*
- [ ] Sentry(웹·앱) 새 오류 확인 *(이 세션)*

## 12-28 출시 후 (당일~며칠)

- [ ] **1.0.1 (7) 심사 제출** — ASC에서 1.0.1 버전 만들고 빌드 7 선택, 데모 계정 정보 유지. *(사용자)*
- [ ] 첫 운영 구독 결제가 생기면 billing-proxy 응답·entitlements 확인. `APPLE_CONSUMPTION_REPLY_ENABLED`는 false 유지. *(이 세션)*
- [ ] 홍보 글 게시 *(사용자)*
- [ ] 메모리·Notion에 출시 기록 *(이 세션)*

## 이후 일정 (참고)

- 12-29~ 웹 목록 개편(랜딩 모바일 줄바꿈 2건 포함)
- 앱 1.1.0 빌드·심사(시점 미정)
- 2027-02-15 Paddle live API 키 만료 전 재발급
- 2027-12-28 trialHistory 만료 문서 삭제 구현
