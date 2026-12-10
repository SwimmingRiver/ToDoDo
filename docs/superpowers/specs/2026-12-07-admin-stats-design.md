# 관리자 통계 (일별 지표 스냅샷) 설계

작성 2026-12-07. 상태: 결정 반영 완료, 사용자 최종 승인 대기.

## 왜

12-28 출시(iOS 1.0.0 공개, 웹 Apple 로그인, 랜딩 App Store 링크) 이후 서비스 상태를 **숫자로 정리해 기록**해 둘 수단이 없다. 웹·앱에 분석 SDK가 없고, ASC 분석·Paddle·Firebase 콘솔은 따로 흩어져 있으며 웹+앱을 합친 사용자 추이는 어디에도 없다.

특히 "활성 사용자"는 Firebase Auth의 `lastRefreshAt`(마지막 토큰 갱신 시각) 같은 **그 순간의 값**이라 그날 찍어 두지 않으면 나중에 재구성할 수 없다. 그래서 출시일부터 매일 자동으로 스냅샷을 남긴다.

이 지표로 알 수 있는 건 "얼마나"(가입·재방문·결제 전환)까지다. "왜"는 의견 보내기·리뷰로 본다 — 이 설계의 범위 밖.

## 목표 / 비목표 / 실패 조건

**목표**
- 12-28부터 매일 1회 지표 스냅샷이 `adminStats/{YYYY-MM-DD}`(KST 날짜)에 쌓인다.
- 운영자가 `/admin/stats`에서 일·주·월로 묶어 본다. 맨 위 숫자는 **7일 활성 사용자**.

**비목표**
- 화면·기능별 사용 빈도, 랜딩 방문자·전환율(분석 SDK가 필요 — 처리방침 위탁 개정 사항이라 별도 판단).
- 실시간 지표, 지표 값에 대한 알림(예: 가입 급증). 단 **크론 실패 알림은 범위 안**(4절).
- AI 사용 횟수(ai-proxy KV `AI_USAGE`에 있음 — 나중에 바인딩 추가로 확장).
- 앱(모바일) 관리자 화면. 웹만.

**실패 조건(동작해도 실패로 본다)**
- 사용자별 정보(uid·이메일 등)가 스냅샷이나 화면에 남는다. **숫자만** 저장한다.
- Firestore Spark 일일 한도를 눈에 띄게 잡아먹는다(목표: 하루 1회 실행에 읽기 수백 건 이하).
- 크론이 조용히 실패해서 빈 날이 생겨도 아무도 모른다.
- 외부에서 호출 가능한 경로로 전체 사용자 목록 읽기 권한이 노출된다.

## 제약

- **Firebase Spark 유지**(사용자 결정 12-07). Firestore 읽기 하루 5만·쓰기 2만.
- **Cloudflare Workers 무료**: 크론 계정당 5개(현재 0개 사용), 한 번 실행에 외부 호출 50회, **크론 1회 CPU 10ms**(네트워크 대기는 제외), 실행 시간 15분. (공식 문서 limits 페이지 2026-11-25 기준 확인)
- 처리방침 4판(12-28 시행)에 "서비스 이용 통계" 목적 행은 없다. 저장물은 집계 숫자뿐이고 원천은 기존 수집 항목(가입·접속 시각, 구독 상태, 할 일 생성 시각)이다. 아래 "사용자 확인 필요" 참고.
- 12-28 이전에 **Worker(크론)만** 운영 배포되면 된다. 화면은 출시 후 배포해도 데이터는 쌓인다.

## 접근 방식 (검토한 3가지)

| | 내용 | 장단점 |
|---|---|---|
| A | 기존 feedback-proxy에 `scheduled` 핸들러 추가 | 가장 빠름(서비스 계정·Firestore REST 있음). 그러나 공개 HTTP Worker에 "전체 사용자 목록 읽기" 권한이 붙어 노출 범위가 커진다. |
| **B (선택)** | **크론 전용 새 Worker `stats-proxy`** | HTTP 경로가 없어 외부에서 호출 불가. 처음에 시크릿 등록·CI job·wrangler.toml 작업이 더 든다. |
| C | GitHub Actions 예약 워크플로 + Node 스크립트(Admin SDK) | 코드는 가장 쉬움. 예약 실행이 수십 분 늦거나 건너뛰어 스냅샷이 불규칙, 운영 관리자 키를 GitHub에 둬야 함. |

사용자가 B를 선택(12-07). 이유: 권한을 외부 호출 불가능한 곳에만 둔다, 추가 수고는 1회성.

화면이 Firestore를 직접 집계하는 방식은 처음부터 제외했다 — 운영자에게 모든 사용자의 `todos` 읽기 권한을 줘야 하고(규칙으로 "개수만" 제한 불가), Auth 사용자 목록은 클라이언트 SDK로 못 읽으며, 추이도 남지 않는다.

## 설계

### 1. 실행

- 새 Worker `stats-proxy/` (구조는 `feedback-proxy/`를 따름: `src/index.ts`, `env.ts`, `googleAuth.ts`, `__tests__/`, `wrangler.toml`, `README.md`).
- `fetch` 핸들러 없음(또는 모든 요청 404). `scheduled` 핸들러만.
- 크론: `10 15 * * *`(UTC) = **매일 00:10 KST**. 대상 날짜 = **실행 시각 기준 KST 어제**.
- 서비스 계정 인증: feedback-proxy `googleAuth.ts`의 JWT 서명·토큰 교환 방식을 그대로 쓴다(복사 또는 `packages/worker-auth`로 공용화 — 빌더 판단). 시크릿 `GOOGLE_SERVICE_ACCOUNT`.
- `fetch` 기본값은 `(input, init) => fetch(input, init)`로 감싼다(전역 fetch를 그대로 담으면 Illegal invocation).

### 2. 지표 정의 (스냅샷 1건 = KST 하루)

시간 경계는 모두 KST 자정. `D` = 대상 날짜.

| 필드 | 정의 | 출처 |
|---|---|---|
| `signups.total` / `.google` / `.apple` | `createdAt`이 D 안인 사용자 수. 제공자는 providerUserInfo로, 둘 다 연결됐으면 양쪽에 센다(합계는 total) | Identity Toolkit `accounts:batchGet` |
| `active.d1` | `lastRefreshAt`(없으면 `lastLoginAt`)이 D 시작 이후인 사용자 수 | 같은 목록 |
| `active.d7` / `.d30` | 같은 시각이 D 끝 기준 최근 7일 / 30일 안 | 같은 목록 |
| `returning.cohortSize` / `.returned` | D−7일에 가입한 사용자 수 / 그중 `lastRefreshAt`이 가입 시각 + 24시간 이후인 수(근사 재방문) | 같은 목록 |
| `users.total` | 현재 전체 사용자 수(제외 계정 빼고) | 같은 목록 |
| `billing.trialStarted.web` / `.apple` / `.google` | 해당 source가 `status == "trialing"`이고 `startedAt`이 D 안. 웹은 `sources.trial`, 스토어는 소개 무료 체험(`isFreeTrial` → `trialing`) | `entitlements` |
| `billing.trialing.web` / `.apple` / `.google` | 실행 시점 해당 source `status == "trialing"`이고 `premiumUntil > 지금` | `entitlements` |
| `billing.activePaid.paddle` / `.apple` / `.google` | 실행 시점 해당 source `status in [active, past_due]`이고 `premiumUntil > 지금` | `entitlements` |
| `billing.cancelScheduled` | 유료 source(paddle·apple·google) 중 아직 유효하면서 `cancelAt != null` 또는 `autoRenew == false`인 사용자 수 | `entitlements` |
| `todos.created` | `createdAt`이 D 안인 todos 문서 수. **반복 회차 자동 생성·AI 플랜 일괄 생성 포함**(화면 라벨 "만들어진 할 일(자동 포함)") — 사용자가 직접 만든 것만 세려면 복합 색인이 필요해 이번엔 하지 않음 | Firestore `runAggregationQuery` count |
| `meta` | `generatedAt`(ISO), `version`(스키마 버전 1), `durationMs` | — |

- **Apple은 `environment == "Production"`만** 센다(Sandbox·TestFlight 제외). Google도 테스트 구매는 제외(빌더가 레코드에서 구분 가능한 필드로).
- **"신규 유료(전환 포함)"는 저장하지 않는다.** 스토어 체험이 유료로 바뀌어도 `startedAt`이 그대로라 날짜로 셀 수 없다. 화면이 전날 스냅샷 대비 `activePaid` 증감으로 보여 준다(순증 — 해지와 상쇄됨을 라벨에 표시).
- **제외 계정**: Worker 변수 `EXCLUDED_UIDS`(쉼표 구분: 운영자 본인, App Store 데모 계정 등)에 든 uid는 모든 사용자·결제 지표에서 뺀다. `todos.created`는 count 쿼리라 제외를 적용하지 않는다(문서에 그 사실을 표시). `manual` source는 유료로 세지 않는다.
- 근사치인 지표(`active.*`, `returning.*`)는 화면에 "근사" 표시. `lastRefreshAt`은 앱·웹이 토큰을 갱신한 시각이라 "앱/웹을 열었음"에 가깝다.
- 탈퇴로 Auth에서 사라진 사용자는 이후 스냅샷에 없다(과거 스냅샷은 그대로).

### 3. Firestore 한도와 CPU

- `entitlements`는 체험·구독 사용자만 문서가 있어 작다 → `runQuery` 전체 읽기(문서 수만큼 읽기). 규모가 커지면 빌더가 조건 쿼리로 줄일 수 있음.
- `todos`는 count 집계 1회(1,000 색인 항목당 읽기 1).
- `accounts:batchGet`은 Firestore 한도와 무관(Auth API). 페이지당 최대 1,000명.
- 저장 1회(`PATCH adminStats/{D}`, 문서 전체 덮어쓰기 → 재실행해도 결과 같음).
- 출시 시점 사용자 규모는 수십 명 이하(12-01 "실사용자 없음" 기록) → 첫날 CPU 문제 없음.
- CPU 10ms: 사용자 목록은 페이지를 받는 즉시 필요한 시각 3개와 제공자만 보고 카운터에 더한다(배열에 쌓지 않음). 사용자 수천 명대에서 빠듯해질 수 있다 → 그때 유료 플랜($5/월)이나 실행 분할로 대응(이번 범위 밖).
- 외부 호출 수: 토큰 1 + batchGet ⌈사용자/1000⌉ + entitlements 1~몇 + count 1 + 저장 1 → 50회 한도 안.

### 4. 실패 처리

- 한 단계라도 실패하면 **문서를 쓰지 않는다**(부분 스냅샷 금지) — 빈 날로 남겨 화면에서 드러나게. `console.error`로 원인 기록(Cloudflare Cron 이벤트·로그에서 확인).
- **실패 시 Discord 알림**(사용자 결정 12-07): 대상 날짜와 실패 단계·HTTP 상태만 보낸다(사용자 정보 없음). 시크릿 `DISCORD_WEBHOOK_URL` — 의견 알림과 같은 채널을 써도 됨. 알림 전송 자체가 실패해도 예외를 다시 던지지 않는다(로그만). ~~성공 시엔 보내지 않는다.~~ → **12-10 변경(사용자 결정):** 성공 시에도 저장 뒤 숫자 요약(가입·활성·재방문·체험·유료·해지 예정·할 일 생성)을 보낸다. "메시지가 안 오면 크론이 안 돈 것"을 구분하기 위해서다. 요약 전송 실패는 결과(ok)를 바꾸지 않는다. 형식은 feedback-proxy `discord.ts`를 따른다.
- CPU 10ms 초과로 Worker가 강제 종료되면 알림 코드도 못 돈다 → 이 경우는 화면의 "스냅샷 없음"과 Cloudflare 로그로만 드러난다(알려진 한계).
- 재실행: 로컬에서 운영 시크릿으로 `wrangler dev --test-scheduled` 후 `/__scheduled?cron=...` 호출, 또는 대상 날짜를 지정하는 작은 수동 실행 경로 — 빌더 판단. 단 **활성 지표는 재실행 시점 값**이라 늦은 재실행은 `meta.generatedAt`으로 구분된다.

### 5. 보안 규칙

```
match /adminStats/{date} {
  allow read: if isOperator();   // 커스텀 클레임 operator == true
  allow write: if false;         // stats-proxy(서비스 계정, 규칙 우회)만 쓴다
}
```
`isOperator()`는 지금 `feedback` 블록 안에만 있다 → 최상위 함수로 올려 두 곳에서 쓴다. `packages/core/src/__rules__/` 규칙 테스트에 추가(운영자 읽기 허용, 일반 사용자·비로그인 거부, 클라이언트 쓰기 거부).

### 6. 서비스 계정 권한

- **기존 서비스 계정(`firebase-adminsdk-fbsvc`) 키를 재사용**(사용자 결정 12-07). 외부 호출이 불가능한 Worker라 노출 경로가 없다. 이 계정엔 이미 아래 두 역할이 있다.
- 필요 권한: Auth 사용자 목록 읽기(`accounts:batchGet`) + Firestore 읽기·쓰기(`entitlements`, `todos` count, `adminStats` 쓰기). 기존 운영 스크립트가 쓰는 조합은 "Firebase Admin SDK Administrator Service Agent + Cloud Datastore User".
- 시크릿 등록은 사용자 터미널에서(`pbpaste | wrangler secret put GOOGLE_SERVICE_ACCOUNT` 식, JSON 파일 내용).

### 7. 관리자 화면 `/admin/stats` (웹)

- 라우트는 `admin/feedback` 옆에 추가, 같은 진입 방식(사이드바 링크 없음, 비운영자는 `/today`로 보냄). `features/adminStats/`(또는 feedback 관리 페이지 구조를 따름).
- 데이터: `adminStats`를 날짜 내림차순 최근 N일(기본 30, 주·월 보기면 최대 90/365) 조회. TanStack Query 키 `["adminStats", range]`.
- 화면 구성(텍스트 스케치):

```
관리자 통계                         [일 | 주 | 월]
────────────────────────────────────────────────
 7일 활성        신규 가입(어제)    유료 구독      체험 중
   128 (▲12)        9 (G6·A3)      14 (웹9·앱5)     6
────────────────────────────────────────────────
 날짜     가입  1일활성 7일활성 재방문(7일전)  새체험  유료(순증)  할일(자동포함)
 12-31     9     41     128    5/8          2     1        310
 12-30     4     38     121    —           1     0        287
 12-29     —  스냅샷 없음 ─────────────────────────────────
```
- 주·월 묶음: 합산 지표(가입·새 체험·할 일)는 합, 시점 지표(활성·유료 구독·체험 중)는 그 구간 **마지막 날 값**, 재방문은 cohort·returned 각각 합산 후 비율.
- 빈 날짜는 "스냅샷 없음" 줄로 표시.
- 근사 지표 옆에 짧은 도움말("앱·웹을 연 시각 기준 근사").
- 스타일은 기존 feedback 관리 페이지와 디자인 토큰을 따른다. 해요체.

### 8. CI·배포

- `.github/workflows/ci.yml`에 `stats-proxy` job 추가(feedback-proxy job 복제: 타입체크·테스트, main push 시 `wrangler deploy`). paths-filter에 `stats-proxy/**`(+ 공용화하면 `packages/worker-auth/**`).
- 문서 PR이 아닌 코드 PR이므로 기존 CI 규칙 그대로.
- 첫 배포 전 사용자: 시크릿 2개(`GOOGLE_SERVICE_ACCOUNT`, `DISCORD_WEBHOOK_URL`) 등록, `EXCLUDED_UIDS` 값(운영자 본인·App Store 데모·테스트 계정 uid) 확정. uid는 레포에 커밋하지 않도록 wrangler 변수가 아닌 시크릿 또는 대시보드 변수로 — 빌더가 README에 절차 기록.

### 9. 일정

1. Worker + 규칙 + 테스트 → develop 병합 → **12-27 이전 main 릴리스로 Worker·규칙 배포**. 12-07 현재 develop == main이라 그 사이 develop에 들어온 다른 변경만 릴리스 PR에서 확인하면 된다. 12-28 00:10에 12-27 스냅샷이 첫 기록(출시 전 기준선), 12-29 00:10에 출시일 12-28 기록.
2. 화면 `/admin/stats` → 출시 후 웹 릴리스(웹 개편 작업과 별개 PR).
3. 웹 릴리스가 12-28 자동 전환(4판·Apple 로그인·랜딩 링크) 설정을 건드리지 않는지 릴리스 때 확인.

## 설계자가 정한 것 (검토 시 확인)

- 스토어 무료 체험은 체험으로 센다, "신규 유료"는 저장하지 않고 화면에서 순증으로 보여 준다.
- `todos.created`는 자동 생성 포함 전체 문서 수.
- 출시 규모가 작아 실행 분할·유료 플랜은 지금 넣지 않는다.

## 빌더에게 맡기는 것

- 서비스 계정 인증 코드: 복사 vs `packages/worker-auth` 공용화.
- 수동 재실행 경로의 형태(로컬 `--test-scheduled` 절차 문서화만으로 충분한지).
- 화면 세부 레이아웃·차트 유무(표만으로 시작해도 됨).
- 테스트 구성(시간 mock으로 KST 경계, `TZ=America/New_York`에서도 통과).

## 사용자 결정 (12-07)

1. **처리방침**: 지금은 개정하지 않는다. 저장물이 집계 숫자뿐이고 원천은 기존 수집 항목이라 "서비스 운영" 범위로 본다. 다음 처리방침 개정 때 목적 표에 "서비스 이용 통계(집계)"를 한 줄 넣는다(법률 자문 아님, 운영자 판단).
2. **크론 알림**: Discord로, 실패 시 단계·원인 / 성공 시 숫자 요약(12-10 변경).
3. **서비스 계정**: 기존 키 재사용. **제외 계정**: 운영자 본인·App Store 데모 계정·테스트 계정.
