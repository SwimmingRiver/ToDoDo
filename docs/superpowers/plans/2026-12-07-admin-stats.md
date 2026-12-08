# 관리자 통계 (일별 지표 스냅샷) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 크론 전용 Worker `stats-proxy`가 매일 00:10 KST에 전날 지표를 `adminStats/{YYYY-MM-DD}`에 저장하고, 운영자가 웹 `/admin/stats`에서 일·주·월로 본다.

**Architecture:** 스냅샷 타입과 주·월 묶음 계산은 `packages/core/src/adminStats/`(Worker·웹 공용). Worker는 Identity Toolkit `accounts:batchGet`(가입·활성), Firestore REST(entitlements 목록, todos count 집계)로 계산해 문서 1개를 덮어쓴다. 실패 시 문서를 쓰지 않고 Discord로 알린다. 웹은 feedback 관리 페이지 패턴을 그대로 따른다.

**Tech Stack:** Cloudflare Workers(Cron Trigger, 무료), TypeScript, vitest, Firestore/Identity Toolkit REST, React + TanStack Query + styled-components, `@firebase/rules-unit-testing`.

**Spec:** `docs/superpowers/specs/2026-12-07-admin-stats-design.md`

## Global Constraints

- 크론 `10 15 * * *`(UTC) = 매일 00:10 KST. 대상 날짜 D = 실행 시각 기준 **KST 어제**. 모든 날짜 경계는 KST 자정(UTC+9, 서머타임 없음).
- 스냅샷에는 **숫자만**. uid·이메일 등 사용자 식별 정보는 저장·로그·Discord 어디에도 넣지 않는다.
- 한 단계라도 실패하면 문서를 쓰지 않는다(부분 스냅샷 금지). 실패 시 Discord 알림(날짜·단계·HTTP 상태만), 알림 실패는 삼킨다. 성공 시 알림 없음.
- 제외 계정: 시크릿 `EXCLUDED_UIDS`(쉼표 구분). 사용자·결제 지표에서 뺀다. `todos.created`엔 적용 안 함.
- Apple·Google은 `environment == "Production"`만 센다. `manual` source는 유료로 세지 않는다.
- Worker의 `fetchFn` 기본값은 `(input, init) => fetch(input, init)`(전역 fetch 직접 대입 금지 — Illegal invocation).
- `stats-proxy`에 HTTP 경로 없음: `fetch` 핸들러는 항상 404.
- 웹 문구는 해요체. 운영자 화면은 사이드바·드로어 링크 없음, 비운영자는 `/today`로.
- 테스트는 시스템 시간 mock(절대 날짜는 mock된 "지금" 기준으로만), `TZ=America/New_York`에서도 통과해야 한다.
- `@tododo/core`는 루트가 아니라 `@tododo/core/dist/adminStats/index.js` 서브패스로 import.
- 서비스 계정은 기존 `firebase-adminsdk-fbsvc` 키 재사용(시크릿 `GOOGLE_SERVICE_ACCOUNT`).

## Review Focus

- **KST 경계**: UTC 15:00~15:10 사이 실행, 또는 TZ가 KST가 아닌 환경에서 D가 하루 밀리지 않아야 한다 → Task 1 `kstDayRange` 테스트(`TZ=America/New_York`).
- **사용자 1,000명 초과(페이지 넘김)**: `nextPageToken`이 있으면 끝까지 따라가야 하고, 무한 루프 없이 끝나야 한다 → Task 2 테스트.
- **필드 누락 사용자**: `lastRefreshAt` 없음(옛 계정), `providerUserInfo` 없음(익명·이메일)도 예외 없이 센다 → Task 2 테스트.
- **비정상 entitlements 문서**: `sources`가 없거나 옛 평면 구조인 문서는 `normalizeEntitlement`가 흡수, 계산이 죽지 않는다 → Task 3 테스트.
- **빈 날 표시**: 스냅샷이 빠진 날짜가 주·월 묶음과 표에서 0이 아니라 "없음"으로 보여야 한다 → Task 7 `rollup` 테스트, Task 8 페이지 테스트.

---

## File Structure

```
packages/core/src/adminStats/
  types.ts            AdminStatsSnapshot 스키마(버전 1)
  kstDate.ts          kstDayRange(now) — KST 하루 경계
  rollup.ts           rollupSnapshots(dates, snapshots, unit) — 일/주/월 묶음
  index.ts            재수출
  __tests__/kstDate.test.ts, rollup.test.ts

stats-proxy/
  package.json, tsconfig.json, wrangler.toml, README.md
  src/env.ts          Env
  src/googleAuth.ts   feedback-proxy/src/googleAuth.ts 복사(테스트 포함 복사)
  src/firestoreValue.ts  fromFirestoreValue (billing-proxy/src/entitlementStore.ts의 것 복사)
  src/authUsers.ts    fetchUserStats — accounts:batchGet 페이지 순회 + 카운트
  src/billing.ts      listEntitlements(REST) + computeBillingStats(순수)
  src/todosCount.ts   countTodosCreated — runAggregationQuery
  src/snapshotStore.ts writeSnapshot — PATCH adminStats/{date}
  src/discord.ts      notifyFailure
  src/runSnapshot.ts  오케스트레이션(단계 이름 붙여 실패 보고)
  src/index.ts        scheduled + fetch(404)
  src/__tests__/*.test.ts

firestore.rules       isOperator() 최상위로, adminStats 규칙
packages/core/src/__rules__/collections.rules.test.ts  adminStats describe 추가

client/src/features/adminStats/
  api/adminStatsApi.ts, api/index.ts
  hooks/useAdminStats.ts, hooks/index.ts
  pages/adminStatsPage.tsx, pages/adminStatsPage.styles.tsx
  api/__tests__/adminStatsApi.test.ts, pages/__tests__/adminStatsPage.test.tsx
client/src/router.tsx  admin/stats 라우트

.github/workflows/ci.yml  statsProxy 필터 + stats-proxy job
```

---

### Task 1: core — 스냅샷 타입과 KST 날짜 경계

**Files:**
- Create: `packages/core/src/adminStats/types.ts`, `kstDate.ts`, `index.ts`
- Test: `packages/core/src/adminStats/__tests__/kstDate.test.ts`

**Interfaces:**
- Produces:
```ts
export interface AdminStatsSnapshot {
  version: 1;
  date: string;                 // "YYYY-MM-DD" KST
  signups: { total: number; google: number; apple: number };
  active: { d1: number; d7: number; d30: number };
  returning: { cohortSize: number; returned: number }; // D-7 가입자
  users: { total: number };
  billing: {
    trialStarted: { web: number; apple: number; google: number };
    trialing: { web: number; apple: number; google: number };
    activePaid: { paddle: number; apple: number; google: number };
    cancelScheduled: number;
  };
  todos: { created: number };
  meta: { generatedAt: string; durationMs: number };
}
export interface KstDayRange { date: string; startMs: number; endMs: number } // [startMs, endMs)
export function kstDayRange(now: Date, offsetDays?: number): KstDayRange; // offsetDays 기본 -1 = 어제
export function kstDateOf(ms: number): string;
```

- [ ] **Step 1: 실패 테스트** — `kstDate.test.ts`:
  - `kstDayRange(new Date("2026-12-28T15:10:00Z"))` → `{ date: "2026-12-28", startMs: Date.parse("2026-12-27T15:00:00Z"), endMs: Date.parse("2026-12-28T15:00:00Z") }` (00:10 KST 12-29 실행 → 어제 12-28).
  - `kstDayRange(new Date("2026-12-28T14:59:00Z"))` → date `"2026-12-27"` (KST 23:59 12-28 → 어제 12-27).
  - `kstDayRange(now, 0)` → 오늘. `kstDateOf(Date.parse("2026-12-31T15:00:00Z"))` → `"2027-01-01"`.
  - 파일 상단 주석: `TZ=America/New_York npx vitest run`에서도 통과해야 함.
- [ ] **Step 2:** `cd packages/core && npx vitest run src/adminStats` → FAIL(모듈 없음)
- [ ] **Step 3: 구현** — 로컬 타임존 게터 금지. `ms + 9h`를 UTC 게터로 읽어 날짜를 만들고, 경계는 `Date.UTC(y,m,d) - 9h`.
- [ ] **Step 4:** `npx vitest run src/adminStats && TZ=America/New_York npx vitest run src/adminStats && npm run build` → PASS, `dist/adminStats/index.js` 생성
- [ ] **Step 5: 커밋** `feat(core): 관리자 통계 스냅샷 타입과 KST 하루 경계`

---

### Task 2: stats-proxy 골격 + Auth 사용자 지표

**Files:**
- Create: `stats-proxy/package.json`(feedback-proxy와 같은 devDeps·scripts, dependencies `@tododo/core: file:../packages/core`), `tsconfig.json`(feedback-proxy 복사), `wrangler.toml`, `src/env.ts`, `src/googleAuth.ts` + `src/__tests__/googleAuth.test.ts`(feedback-proxy 것 복사·경로만 수정), `src/authUsers.ts`
- Test: `stats-proxy/src/__tests__/authUsers.test.ts`

`wrangler.toml`:
```toml
name = "tododo-stats-proxy"
main = "src/index.ts"
compatibility_date = "2025-01-01"
workers_dev = false

[vars]
FIREBASE_PROJECT_ID = "tododo-83576"

[triggers]
crons = ["10 15 * * *"]  # 매일 00:10 KST
```
`Env`: `FIREBASE_PROJECT_ID`, `GOOGLE_SERVICE_ACCOUNT`, `DISCORD_WEBHOOK_URL`, `EXCLUDED_UIDS`(모두 string, 마지막 3개는 시크릿).

**Interfaces:**
- Consumes: `KstDayRange`, `kstDayRange` (Task 1)
- Produces:
```ts
export interface UserStats {
  signups: AdminStatsSnapshot["signups"];
  active: AdminStatsSnapshot["active"];
  returning: AdminStatsSnapshot["returning"];
  users: AdminStatsSnapshot["users"];
}
export async function fetchUserStats(args: {
  projectId: string; getToken: () => Promise<string>; day: KstDayRange;
  excluded: ReadonlySet<string>; fetchFn?: typeof fetch;
}): Promise<UserStats>;
export const parseExcludedUids: (raw: string | undefined) => Set<string>;
```

- [ ] **Step 1: 실패 테스트** — `authUsers.test.ts`, 응답 목(`{ users: [...], nextPageToken? }`):
  - URL이 `https://identitytoolkit.googleapis.com/v1/projects/p/accounts:batchGet?maxResults=1000`, 두 번째 호출에 `&nextPageToken=t1`, 토큰 없으면 멈춤(총 호출 2회).
  - D = 12-28 기준: `createdAt`(ms 문자열)이 D 안이고 provider `google.com`인 사용자 → `signups.total 1, google 1`; google·apple 둘 다 연결 → google·apple 각 +1, total +1.
  - `lastRefreshAt`(ISO)이 D 시작 이후 → d1·d7·d30 모두; D−3 → d7·d30만; D−20 → d30만; `lastRefreshAt` 없으면 `lastLoginAt`(ms) 사용; 둘 다 없으면 활성 아님.
  - 재방문: D−7에 가입, `lastRefreshAt` ≥ 가입 + 24h → `returning { cohortSize: 1, returned: 1 }`; 가입 + 1h → `returned 0`.
  - `excluded`에 든 uid(`localId`)는 모든 카운트에서 빠지고 `users.total`에도 없음.
  - `providerUserInfo` 없는 사용자도 total·active엔 센다.
  - 200이 아니면 `Error`에 상태 코드 포함(`accounts:batchGet 실패 (403)`).
  - `parseExcludedUids(" a, b ,,")` → `Set{"a","b"}`, `undefined` → 빈 Set.
- [ ] **Step 2:** `cd stats-proxy && npm install && npx vitest run src/__tests__/authUsers.test.ts` → FAIL
- [ ] **Step 3: 구현** — 페이지를 받는 즉시 카운터에 더하고 사용자 배열을 쌓지 않는다(CPU 10ms). 활성 기준 시각 = `lastRefreshAt` 파싱값 ?? `Number(lastLoginAt)`. d7 = `[endMs − 7일, endMs)`, d30 = `[endMs − 30일, endMs)`, d1 = `≥ startMs`(실행 직전 10분 포함 허용 — 스펙의 근사).
- [ ] **Step 4:** `npx vitest run && npm run typecheck` → PASS
- [ ] **Step 5: 커밋** `feat(stats-proxy): Worker 골격과 Auth 가입·활성 지표`

---

### Task 3: 결제 지표

**Files:**
- Create: `stats-proxy/src/firestoreValue.ts`(billing-proxy `fromFirestoreValue`·`FirestoreValue` 복사), `stats-proxy/src/billing.ts`
- Test: `stats-proxy/src/__tests__/billing.test.ts`

**Interfaces:**
- Consumes: `normalizeEntitlement`, `EntitlementDoc` from `@tododo/core/dist/entitlement/index.js`; `KstDayRange`
- Produces:
```ts
export async function listEntitlements(args: {
  projectId: string; getToken: () => Promise<string>; fetchFn?: typeof fetch;
}): Promise<{ uid: string; doc: EntitlementDoc }[]>;   // GET documents/entitlements?pageSize=300, pageToken 순회
export function computeBillingStats(
  docs: { uid: string; doc: EntitlementDoc }[], day: KstDayRange, nowMs: number, excluded: ReadonlySet<string>,
): AdminStatsSnapshot["billing"];
```

- [ ] **Step 1: 실패 테스트** — `computeBillingStats`(now = D 다음 날 00:10 KST):
  - `trial` source `status trialing`, `startedAt` D 안, `premiumUntil` 미래 → `trialStarted.web 1`, `trialing.web 1`.
  - apple `status trialing`, Production, startedAt D 안 → `trialStarted.apple 1`, `trialing.apple 1`; 같은 것 Sandbox → 모두 0.
  - google `environment Sandbox` → 무시.
  - paddle `status active`, `premiumUntil` 미래 → `activePaid.paddle 1`; `past_due`도 1; `premiumUntil` 과거면 0; `status trialing`이면 activePaid 0.
  - apple active, `autoRenew false` → `cancelScheduled 1`; paddle active, `cancelAt` 있음 → 1; 한 사용자가 둘 다여도 사용자당 1.
  - `manual` active → 어떤 지표에도 안 셈. excluded uid → 전부 0.
  - `listEntitlements`: `nextPageToken` 따라 2페이지, 문서 이름 끝 세그먼트가 uid, `fields` → `normalizeEntitlement(fromFirestoreValue({mapValue:{fields}}))`; `sources` 없는 문서도 예외 없음; 200 아니면 `entitlements 조회 실패 (상태)`.
- [ ] **Step 2:** `npx vitest run src/__tests__/billing.test.ts` → FAIL
- [ ] **Step 3: 구현** — `normalizeEntitlement`의 정확한 시그니처는 billing-proxy `entitlementStore.ts:74` 사용법을 따른다.
- [ ] **Step 4:** `npx vitest run && npm run typecheck` → PASS
- [ ] **Step 5: 커밋** `feat(stats-proxy): 체험·유료 구독 지표`

---

### Task 4: 할 일 count, 저장, 실패 알림, 크론 연결

**Files:**
- Create: `stats-proxy/src/todosCount.ts`, `snapshotStore.ts`, `discord.ts`, `runSnapshot.ts`, `index.ts`
- Test: `stats-proxy/src/__tests__/todosCount.test.ts`, `snapshotStore.test.ts`, `runSnapshot.test.ts`, `index.test.ts`

**Interfaces:**
- Consumes: Task 1~3 전부
- Produces:
```ts
export async function countTodosCreated(a: { projectId; getToken; day: KstDayRange; fetchFn? }): Promise<number>;
export async function writeSnapshot(a: { projectId; getToken; snapshot: AdminStatsSnapshot; fetchFn? }): Promise<void>;
export async function notifyFailure(webhookUrl: string, date: string, step: string, detail: string, fetchFn?): Promise<void>;
export type SnapshotStep = "token" | "users" | "billing" | "todos" | "write";
export async function runSnapshot(env: Env, now: Date, deps?: { fetchFn?: typeof fetch; nowMs?: () => number }):
  Promise<{ ok: true; date: string } | { ok: false; date: string; step: SnapshotStep; error: string }>;
```

- [ ] **Step 1: 실패 테스트**
  - `countTodosCreated`: POST `.../documents:runAggregationQuery`, body의 where가 `createdAt >= new Date(startMs).toISOString()` AND `< new Date(endMs).toISOString()`(stringValue), aggregation alias `n` count; 응답 `[{ result: { aggregateFields: { n: { integerValue: "42" } } } }]` → `42`.
  - `writeSnapshot`: `PATCH .../documents/adminStats/2026-12-28`, 숫자는 `integerValue`, 중첩은 `mapValue`, `meta.generatedAt`은 `stringValue`.
  - `notifyFailure`: 본문 `content`에 날짜·단계 포함, `allowed_mentions: { parse: [] }`; 실패 응답이면 throw.
  - `runSnapshot`(fetchFn 목으로 경로별 응답): 정상 → `writeSnapshot` 1회, 결과 `ok: true`, Discord 호출 0회. `entitlements` 500 → `{ ok:false, step:"billing" }`, **PATCH 호출 0회**, Discord 1회(본문에 `billing`·`500`, uid 없음). Discord도 실패하면 예외 없이 같은 결과 반환.
  - `index`: `fetch` 어떤 요청이든 404. `scheduled(event, env, ctx)`는 `ctx.waitUntil(runSnapshot(env, new Date(event.scheduledTime)))`.
- [ ] **Step 2:** `npx vitest run` → 새 테스트 FAIL
- [ ] **Step 3: 구현** — `runSnapshot`은 토큰 공급자 하나를 만들어 세 조회에 공유, 단계마다 try/catch로 `step`을 붙인다. users·billing·todos는 `Promise.all` 가능(외부 호출 수는 그대로). `durationMs`는 `nowMs()` 차이. 실패 시 `console.error`(단계·메시지만).
- [ ] **Step 4:** `npx vitest run && npm run typecheck` → PASS
- [ ] **Step 5: 커밋** `feat(stats-proxy): 할 일 집계·스냅샷 저장·실패 알림과 크론 연결`

---

### Task 5: Firestore 규칙

**Files:**
- Modify: `firestore.rules` (feedback 블록 안 `isOperator()`를 `match /databases/{database}/documents {` 바로 아래로 옮김), adminStats 블록 추가
- Test: `packages/core/src/__rules__/collections.rules.test.ts` (`describe("adminStats")`)

```
match /adminStats/{date} {
  // 관리자 통계 스냅샷. stats-proxy(서비스 계정, 규칙 우회)만 쓴다.
  allow read: if isOperator();
  allow write: if false;
}
```

- [ ] **Step 1: 실패 테스트** — seed `adminStats/2026-12-28`; 운영자 읽기 성공, 운영자 목록 조회(`getDocs(collection)`) 성공, 일반 사용자·비로그인 읽기 실패, `operator: "true"`(문자열) 실패, 운영자 쓰기·삭제 실패. 기존 feedback 테스트는 그대로 통과해야 함.
- [ ] **Step 2:** `cd packages/core && npm run test:rules` → adminStats FAIL (JDK 21·포트 8085 필요 — 메모리 firestore-rules-tests)
- [ ] **Step 3: 구현** — 위 규칙.
- [ ] **Step 4:** `npm run test:rules` → 전부 PASS
- [ ] **Step 5: 커밋** `feat(rules): adminStats 운영자 읽기 전용`

---

### Task 6: CI 배포 job + README

**Files:**
- Modify: `.github/workflows/ci.yml` — `changes.outputs.statsProxy`, 필터 `statsProxy: ['stats-proxy/**', 'packages/core/**', '.github/workflows/ci.yml']`, `stats-proxy` job(billing-proxy job을 복제: core 의존 설치 방식 동일, Node 22, typecheck·test, main push 시 `npm run deploy`)
- Create: `stats-proxy/README.md`

README에 들어갈 것: 무엇을 하는지(스펙 링크), 시크릿 3개 등록 절차 — 사용자 터미널에서 `pbpaste | npx wrangler secret put GOOGLE_SERVICE_ACCOUNT`(서비스 계정 JSON 파일 내용), `DISCORD_WEBHOOK_URL`, `EXCLUDED_UIDS`(쉼표 구분 uid; 레포에 커밋 금지), **첫 배포 전 시크릿이 없으면 크론이 실패 알림도 못 보냄**, 로컬 수동 실행(`npx wrangler dev --test-scheduled` 후 `curl "http://localhost:8787/__scheduled?cron=10+15+*+*+*"`, 활성 지표는 실행 시점 값), 무료 플랜 CPU 10ms 한계와 대응.

- [ ] **Step 1:** job 추가 후 `npx --yes actionlint .github/workflows/ci.yml`(없으면 YAML 파싱 확인: `python3 -c "import yaml,sys;yaml.safe_load(open('.github/workflows/ci.yml'))"`) → 오류 없음
- [ ] **Step 2:** `cd stats-proxy && npx wrangler deploy --dry-run --outdir /tmp/stats-dry` → 번들 성공, 출력에 cron `10 15 * * *`
- [ ] **Step 3: 커밋** `ci: stats-proxy 테스트·배포 job`

---

### Task 7: 웹 — 묶음 계산과 데이터 조회

**Files:**
- Create: `packages/core/src/adminStats/rollup.ts` (+ index 재수출), `client/src/features/adminStats/api/adminStatsApi.ts`, `api/index.ts`, `hooks/useAdminStats.ts`, `hooks/index.ts`
- Test: `packages/core/src/adminStats/__tests__/rollup.test.ts`, `client/src/features/adminStats/api/__tests__/adminStatsApi.test.ts`

**Interfaces:**
- Produces:
```ts
export type RollupUnit = "day" | "week" | "month";
export interface StatsRow {
  label: string;                 // day "12-28", week "12-22 주"(월요일 시작), month "2026-12"
  missingDays: number;           // 구간 안 스냅샷 없는 날 수
  snapshot: AdminStatsSnapshot | null; // 구간 전부 없으면 null
  paidNetChange: number | null;  // activePaid 합 − 직전 구간 마지막 값 합, 직전 없으면 null
}
export function rollupSnapshots(dates: string[], byDate: Map<string, AdminStatsSnapshot>, unit: RollupUnit): StatsRow[]; // dates 내림차순
// client
export const listAdminStats: (days: number) => Promise<AdminStatsSnapshot[]>; // orderBy documentId desc, limit(days)
export const useAdminStats: (isOperator: boolean, days: number) => UseQueryResult<AdminStatsSnapshot[]>; // key ["adminStats", days]
```

- [ ] **Step 1: 실패 테스트** — `rollup.test.ts`:
  - day: 날짜마다 1행, 없는 날 `snapshot null, missingDays 1`.
  - week/month: 합산 필드(signups.*, billing.trialStarted.*, todos.created) 합; 시점 필드(active.*, users.total, billing.trialing.*, billing.activePaid.*, cancelScheduled)는 구간 **마지막으로 있는 날** 값; returning은 cohortSize·returned 각각 합.
  - `paidNetChange`: day 12-29 activePaid 합 5, 12-28 합 3 → 2; 직전 행이 null이면 null.
  - `adminStatsApi.test.ts`: firestore 목으로 `collection(db,"adminStats")`, `orderBy(documentId(),"desc")`, `limit(30)` 호출 확인.
- [ ] **Step 2:** core·client 각각 vitest → FAIL
- [ ] **Step 3: 구현** — 주 경계는 월요일(KST 날짜 문자열 기준 계산, 로컬 타임존 게터 금지). 훅은 `enabled: isOperator`.
- [ ] **Step 4:** `cd packages/core && npx vitest run src/adminStats && npm run build`, `cd client && npx vitest run src/features/adminStats` → PASS
- [ ] **Step 5: 커밋** `feat(admin-stats): 일·주·월 묶음과 스냅샷 조회`

---

### Task 8: 웹 — `/admin/stats` 화면

**Files:**
- Create: `client/src/features/adminStats/pages/adminStatsPage.tsx`, `adminStatsPage.styles.tsx`
- Modify: `client/src/router.tsx` (FeedbackAdminChunk와 같은 방식으로 lazy chunk + `path: "admin/stats"`)
- Test: `client/src/features/adminStats/pages/__tests__/adminStatsPage.test.tsx`

화면(스펙 7절 스케치): 상단 `[일 | 주 | 월]` 토글(조회 일수 30 / 90 / 365), 요약 카드 4개 — **7일 활성**(최신 스냅샷 `active.d7`, 직전 대비 ▲▼), 신규 가입(최신 날 total, "G·A" 내역), 유료 구독(activePaid 합, "웹 paddle·앱 apple+google"), 체험 중(trialing 합). 표 열: 날짜 / 가입 / 1일 활성 / 7일 활성 / 재방문(returned/cohortSize, 0이면 "—") / 새 체험 / 유료(순증) / 할 일(자동 포함). 스냅샷 없는 행은 "스냅샷 없음" 한 칸. 활성·재방문 열 머리에 도움말 `앱·웹을 연 시각 기준 근사예요`. 유료(순증) 머리에 `해지와 상쇄된 순증이에요`. 스타일은 `feedbackAdminPage.styles.tsx`의 Container/Body 패턴과 `colors` 토큰.

- [ ] **Step 1: 실패 테스트** — `useIsOperator`·`useAdminStats` 목:
  - 비운영자 → `/today`로 이동.
  - 스냅샷 2개(12-28, 12-27) + 12-26 없음 → "7일 활성" 카드에 최신 값, 표 3행 중 12-26 행에 "스냅샷 없음".
  - "주" 클릭 → `useAdminStats`가 `90`으로 호출.
  - 조회 오류 → `role="alert"` 문구 `통계를 불러오지 못했어요. 잠시 후 새로고침해 주세요.`
  - 빈 목록 → `아직 쌓인 통계가 없어요`.
- [ ] **Step 2:** `cd client && npx vitest run src/features/adminStats` → FAIL
- [ ] **Step 3: 구현** — 표 행 계산은 `rollupSnapshots` 사용, 날짜 목록은 최신 스냅샷 날짜부터 조회 일수만큼 거꾸로.
- [ ] **Step 4:** `npx vitest run src/features/adminStats && npm run typecheck && npm run lint` → PASS. 운영자 계정으로 로컬 에뮬레이터에 시드 문서 2개 넣고 화면 실측(메모리 local-emulator-authed-ui-preview 절차).
- [ ] **Step 5: 커밋** `feat(admin-stats): 운영자 통계 화면`

---

## 배포 순서 (실행 후, 사용자와)

1. Task 1~6을 PR 1개로 develop 병합 → 사용자가 시크릿 3개 등록(`stats-proxy` Worker는 첫 deploy 전엔 없으므로 `wrangler secret put`이 Worker를 만든다 — README 절차) → **12-27 이전 main 릴리스**.
2. 배포 직후 로컬에서 운영 시크릿 없이 확인할 수 없으니, 12-28 00:10 KST 이후 Firestore 콘솔에서 `adminStats/2026-12-27` 생성 확인(Discord 알림 없음 = 성공).
3. Task 7~8은 별도 PR, 출시 후 웹 릴리스. 릴리스 때 12-28 자동 전환 설정을 건드리지 않았는지 확인.
