# 도도 알림 메시지 1단계(상황 문구) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 마감 알림 본문 앞에 할 일 상황(진행도·상태·기간)에 맞춘 도도 말투 한 줄을 붙여 모든 회원에게 보낸다.

**Architecture:** 상황 판단과 문구 고르기는 `@tododo/core`의 순수 함수로 두고(웹·앱·Worker 공용 규칙), `reminder-proxy`가 발송 직전에 할 일 상세와 하위 할 일 진행도를 읽어 본문을 만든다. 벨 기록·웹·앱 코드는 바꾸지 않는다.

**Tech Stack:** TypeScript, Cloudflare Workers + Durable Objects, Firestore REST(서비스 계정), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-dodo-reminder-messages-design.md` (1단계 절만 구현)

## Global Constraints

- 문구는 해요체. **아래 "확정 문구" 표 외의 문구를 쓰지 않는다**(사용자 검토로 확정, 초안으로 배포 금지).
- 본문 형식: `[상황 문구] [시점 문구]`. 시점 문구는 기존 `reminderBody(offset)` 그대로. 상황이 `none`이면 시점 문구만(지금과 동일).
- 임계값: 하위 할 일 **2개 이상** + 완료 비율 **≥ 0.7** → almostDone. 기간 **≥ 7일** + `doing` → inProgressLong.
- 상태 값: `todo` / `doing` / `done`.
- 하위 할 일 조회 실패는 알림을 막지 않는다(진행도 없이 판단).
- 벨 기록(`history`)·웹·앱 코드는 수정하지 않는다.
- `packages/core/dist`는 커밋 대상이다. core 소스를 바꾸면 `npm run build` 후 dist를 같이 커밋한다(CI가 `git diff --exit-code -- dist`로 검사).
- 테스트에 실제 오늘 날짜를 쓰지 않는다. 고정 기준 시각 상수 + 상대 오프셋으로 만든다(기존 테스트 방식).

## 확정 문구 (12-06 사용자 확정)

| 상황 | 조건 | 문구 후보 |
|---|---|---|
| almostDone | 하위 할 일 ≥ 2, 완료 비율 ≥ 0.7 (상태 무관) | "거의 다 했어요!" / "조금만 더 하면 끝이에요!" / "마지막 한 걸음만 남았어요!" |
| inProgressLong | `doing`, 기간 ≥ 7일 | "{days}일 동안 시간이 있었는데, 지금쯤은 다 했겠죠?" / "{days}일 동안 함께한 일이에요. 오늘 끝내 봐요!" |
| inProgress | `doing` | "하고 있는 거 알아요. 마무리만 남았어요!" / "잘하고 있어요. 이제 끝내러 가 봐요!" |
| notStarted | `todo` | "이거 잊으신 건 아니죠?" / "슬슬 시작해 볼까요?" / "도도가 살짝 알려 드려요. 시작해 볼까요?" |
| none | 그 외 | (상황 문구 없음) |

- 스펙은 notStarted에 제목을 넣는 안이었으나, 알림 제목 줄에 이미 할 일 제목이 있어 중복되고 한국어 조사("을/를")가 제목마다 달라 어색해지므로 **제목을 넣지 않는다**(Claude 판단, 사용자 검토 대상).
- 예시 본문: "거의 다 했어요! 30분 후 마감이에요", "이거 잊으신 건 아니죠? 1시간 후 마감이에요".
- **시점별 제외(12-06 최종 리뷰 후 사용자 확정):** 정각(0) 알림에서는 notStarted의 "슬슬 시작해 볼까요?"·"도도가 살짝 알려 드려요. 시작해 볼까요?"를, 하루 전(1440) 알림에서는 "{days}일 동안 함께한 일이에요. 오늘 끝내 봐요!"를 뺀다(시점 문구와 앞뒤가 안 맞음).

## Review Focus

1. **날짜 이상값** — `dueAt`이 시작일보다 앞서거나 `startAt`·`createdAt`이 없거나 파싱 불가 → 기간 조건만 거짓, 나머지 판단은 정상. (Task 1 테스트)
2. **하위 할 일 조회 실패** — Firestore 오류여도 알림은 상태 기반 문구로 간다. (Task 3 테스트)
3. **재시도 시 같은 문구** — 같은 `todoId + fireAt`이면 항상 같은 후보를 고른다. (Task 1 테스트)
4. **반복 회차** — `startAt = dueAt`이라 기간 0일 → inProgressLong 아님. (Task 1 테스트)
5. **타임존 무관** — 기간은 ms 차이로 계산하므로 `TZ=America/New_York`에서도 같은 결과. (Task 1 Step 4)

---

### Task 1: core — 상황 판단과 본문 생성

**Files:**
- Create: `packages/core/src/reminders/message.ts`
- Modify: `packages/core/src/reminders/index.ts` (re-export)
- Test: `packages/core/src/reminders/__tests__/message.test.ts`
- Build output: `packages/core/dist/reminders/*`

**Interfaces:**
- Produces:
  ```ts
  export type ReminderSituation = "almostDone" | "inProgressLong" | "inProgress" | "notStarted" | "none";
  export interface ChildProgress { total: number; done: number }
  export interface SituationInput {
    status: string;
    dueAt: string;
    startAt: string | null;
    createdAt: string | null;
    children: ChildProgress | null; // null = 조회 실패/모름
  }
  export const ALMOST_DONE_MIN_CHILDREN = 2;
  export const ALMOST_DONE_RATIO = 0.7;
  export const LONG_TASK_DAYS = 7;
  export const classifyReminderSituation: (input: SituationInput) => { situation: ReminderSituation; days: number | null };
  export const buildReminderMessage: (args: { situation: ReminderSituation; days: number | null; offset: ReminderOffsetMinutes; seed: string }) => string;
  ```
  `days` = `floor((dueAt − (startAt ?? createdAt)) / 1일)`, 계산 불가거나 음수면 `null`.

- [ ] **Step 1: 실패하는 테스트 작성** (`message.test.ts`, 기준 시각 상수 `BASE` + 일 단위 오프셋)
  - `classifyReminderSituation`
    - 하위 3개 중 3개 완료(1.0), status `todo` → `almostDone`
    - 하위 10개 중 7개 완료 → `almostDone`; 10개 중 6개 → almostDone 아님
    - 하위 1개 중 1개 완료 → almostDone 아님(최소 2개)
    - `children: null`, status `todo` → `notStarted`
    - status `doing`, startAt = due − 10일 → `{ situation: "inProgressLong", days: 10 }`
    - status `doing`, startAt 없음, createdAt = due − 7일 → `inProgressLong`, days 7
    - status `doing`, 기간 6일 → `inProgress`
    - status `doing`, startAt = dueAt(반복 회차) → `inProgress`, days 0
    - status `doing`, startAt이 dueAt보다 뒤 → `inProgress`, days `null`
    - status `doing`, startAt·createdAt 모두 null 또는 `"not-a-date"` → `inProgress`, days `null`
    - status `"weird"` → `none`
  - `buildReminderMessage`
    - `none`, offset 30 → `"30분 후 마감이에요"` (기존 `reminderBody`와 동일)
    - `almostDone`, offset 30 → 확정 문구 후보 중 하나 + `" 30분 후 마감이에요"`로 끝남
    - `inProgressLong`, days 10 → `{days}`가 `10`으로 치환되고 `{`가 남지 않음
    - 같은 seed로 두 번 호출 → 같은 결과; seed 20개(`t0:1`…`t19:1`)로 notStarted 호출 → 서로 다른 결과가 2개 이상

- [ ] **Step 2: 실패 확인**
  Run: `cd packages/core && npx vitest run src/reminders/__tests__/message.test.ts`
  Expected: FAIL (모듈 없음)

- [ ] **Step 3: `message.ts` 구현**
  - 문구 후보는 `REMINDER_SITUATION_LINES: Record<Exclude<ReminderSituation, "none">, readonly string[]>` 상수(위 확정 문구 표 그대로).
  - 후보 선택은 seed 문자열의 FNV-1a 32비트 해시 `% 후보 수`(결정론적, 의존성 없음).
  - 판단 순서: almostDone → (`doing`이면) inProgressLong/inProgress → (`todo`면) notStarted → none.
  - firebase import 금지(파일 상단 주석의 core 원칙 유지).
  - `index.ts`에서 `export * from "./message"`.

- [ ] **Step 4: 통과 확인(두 타임존)**
  Run: `cd packages/core && npx vitest run src/reminders && TZ=America/New_York npx vitest run src/reminders`
  Expected: 둘 다 PASS

- [ ] **Step 5: dist 빌드**
  Run: `cd packages/core && npm run build && git status --short dist`
  Expected: `dist/reminders/message.*`와 `dist/reminders/index.*` 변경만 보임

- [ ] **Step 6: 커밋**
  ```bash
  git add packages/core/src/reminders packages/core/dist/reminders
  git commit -m "feat(core): 마감 알림 상황 판단과 도도 문구 생성"
  ```

### Task 2: reminder-proxy — 할 일 날짜와 하위 진행도 읽기

**Files:**
- Modify: `reminder-proxy/src/schedule.ts` (`ReminderTodo`에 필드 추가)
- Modify: `reminder-proxy/src/firestore.ts` (`toReminderTodo`, `getChildProgress` 추가)
- Test: `reminder-proxy/src/__tests__/firestore.test.ts`
- Modify(타입 맞춤): 다른 테스트의 `ReminderTodo` 픽스처(`alarmRunner.test.ts`, `schedule.test.ts` 등)에 새 필드 기본값 추가

**Interfaces:**
- Consumes: `ChildProgress` (Task 1)
- Produces:
  - `ReminderTodo`에 `startAt: string | null; createdAt: string | null` 추가 (문자열이 아니면 null)
  - `FirestoreClient.getChildProgress(uid: string, parentId: string): Promise<ChildProgress>` — `todos`에서 `userId == uid AND parentId == parentId` runQuery, `total` = 문서 수, `done` = `status == "done"` 수. 보관(archived)된 하위 할 일도 센다(보관은 주로 완료된 일이라 진행도에 포함하는 게 실제와 맞음). 실패 응답이면 `FirestoreError` throw.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `toReminderTodo`: `startAt`·`createdAt` stringValue → 그대로, 필드 없음 → `null`, `timestampValue`도 문자열로(기존 `decodeValue` 동작).
  - `getChildProgress`: fetch mock이 문서 3개(`done`,`done`,`todo`) + `{ readTime }`만 있는 행 1개 반환 → `{ total: 3, done: 2 }`; 요청 body의 `where`에 `userId == "u1"`과 `parentId == "p1"` 필터가 모두 있음; 응답 500 → `FirestoreError` reject.

- [ ] **Step 2: 실패 확인**
  Run: `cd reminder-proxy && npx vitest run src/__tests__/firestore.test.ts`
  Expected: FAIL

- [ ] **Step 3: 구현** — `queryUpcomingTodos`의 runQuery·행 필터 패턴과 `fieldFilter` 헬퍼를 재사용. 등호 2개 조합이라 복합 색인이 필요 없다.

- [ ] **Step 4: 통과·타입 확인**
  Run: `cd reminder-proxy && npm run typecheck && npm test`
  Expected: 타입 에러 0, 전체 PASS

- [ ] **Step 5: 커밋**
  ```bash
  git add reminder-proxy/src
  git commit -m "feat(reminder-proxy): 할 일 시작·생성일과 하위 할 일 진행도 조회"
  ```

### Task 3: reminder-proxy — 발송 본문에 상황 문구 적용

**Files:**
- Modify: `reminder-proxy/src/alarmRunner.ts` (`AlarmDeps.firestore`에 `getChildProgress` 추가, `deliver`에 `body` 인자)
- Modify: `reminder-proxy/src/scheduler.ts` 등 `AlarmDeps`를 만드는 곳(타입만 맞추면 되는지 확인)
- Test: `reminder-proxy/src/__tests__/alarmRunner.test.ts`
- Modify: `reminder-proxy/README.md`의 무료 한도·Firestore 읽기 계산(해당 절이 있으면): 발송 1건당 runQuery 1회 + 하위 문서 수만큼 읽기 추가

**Interfaces:**
- Consumes: `classifyReminderSituation`, `buildReminderMessage` (Task 1, `@tododo/core/dist/reminders/index.js`에서 import), `getChildProgress` + 새 `ReminderTodo` 필드 (Task 2)
- Produces: 없음(최종 동작)

- [ ] **Step 1: 실패하는 테스트 작성** (기존 `firestore` mock에 `getChildProgress: vi.fn(async () => ({ total: 0, done: 0 }))` 추가)
  - 하위 3/3 완료인 할 일 발송 → `sendPush`의 `body`가 almostDone 후보 중 하나로 시작하고 `" 30분 후 마감이에요"`로 끝남
  - status `todo`, 하위 없음 → body가 notStarted 후보로 시작
  - `getChildProgress`가 reject → 알림은 발송되고(`sendPush` 호출됨) body는 notStarted 후보로 시작, 예약은 재시도로 남지 않음
  - status `doing`, startAt = dueAt − 10일 → body에 `"10일"` 포함
  - 벨 기록(`store` history 항목)은 기존과 같은 필드(`title`, `offsetMinutes`, …)만 가짐 — body 미저장
  - 기존 테스트 중 body를 `"30분 후 마감이에요"`로 단언하던 것이 있으면, 해당 픽스처가 `none`이 되도록(status 등) 맞추지 말고 **새 기대값으로 고친다**(기본 픽스처 status `todo` → notStarted가 정상 동작)

- [ ] **Step 2: 실패 확인**
  Run: `cd reminder-proxy && npx vitest run src/__tests__/alarmRunner.test.ts`
  Expected: FAIL

- [ ] **Step 3: 구현**
  - `runAlarm`의 `decision.send && current` 분기에서 `getChildProgress`를 try/catch(실패 시 `console.error` 후 `null`)로 부르고, `classifyReminderSituation` → `buildReminderMessage({ …, offset: entry.offsetMinutes, seed: \`${entry.todoId}:${entry.fireAt}\` })`로 body 생성.
  - `deliver(deps, entry, title, body)`로 넘기고 `reminderBody` 직접 호출은 제거.
  - `addHistory` 호출은 그대로 둔다.

- [ ] **Step 4: 통과·타입 확인(두 타임존)**
  Run: `cd reminder-proxy && npm run typecheck && npm test && TZ=America/New_York npm test`
  Expected: 타입 에러 0, 모두 PASS

- [ ] **Step 5: 커밋**
  ```bash
  git add reminder-proxy
  git commit -m "feat(reminder-proxy): 마감 알림 본문에 도도 상황 문구 적용"
  ```

### Task 4: 로컬 실측과 PR 준비

**Files:** 없음(검증). 문제 발견 시 해당 Task로 돌아가 수정.

- [ ] **Step 1: 로컬 실행** — `reminder-proxy`에서 `npx wrangler dev`, 클라이언트는 `VITE_REMINDER_PROXY_URL=http://localhost:8787 npm run dev`(client/.env의 운영 URL 함정 회피).
- [ ] **Step 2: 상황별 실제 알림 수신 확인** — 마감 10분 뒤 할 일을 상황별로 만들고(① 하위 3개 중 3개 완료 ② 시작 전 ③ 진행 중 + 시작일 10일 전 ④ 진행 중 + 시작일 오늘) 알림 "10분 전"으로 받아 OS 알림·앱 내 토스트 본문을 확인. 벨 기록은 기존 형식(`10분 후 마감이에요 · 방금`) 그대로인지 확인.
- [ ] **Step 3: 전체 검증**
  Run: `cd packages/core && npm test && npm run build && git diff --exit-code -- dist` / `cd reminder-proxy && npm run typecheck && npm test`
  Expected: 모두 통과, dist 차이 없음
- [ ] **Step 4: PR** — develop 대상. PR 본문에 "develop 병합 = 다음 main 릴리스에서 reminder-proxy 자동 배포로 전원 알림 문구 변경"과 확정 문구 표를 적는다. (사용자가 `/ship-pr`로 진행)
