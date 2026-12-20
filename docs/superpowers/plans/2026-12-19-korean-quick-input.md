# 한국어 빠른 입력 파싱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 한 줄 입력("내일 오후 3시 보고서 제출")에서 날짜·시간·반복을 뽑아내는 규칙 기반 순수 함수 `parseQuickInput`을 core에 만들고, 이후 웹·앱 빠른 추가 입력창에 칩 UI로 연결한다.

**Architecture:** 종류별(recurrence/date/time) 규칙 표가 각자 글에서 위치(span) 있는 일치를 찾고, 엔진이 겹침(더 긴 일치 우선)·같은 종류 중복(첫 일치만)·`disabled`를 정리해 토큰과 제목을 만든다. 마지막 단계(resolve)가 토큰을 `startAt`/`dueAt`/`recurrence`로 합친다. 규칙을 엔진에 주입할 수 있게(`createParser(rules)`) 만들어 엔진을 규칙 없이도 테스트한다.

**Tech Stack:** TypeScript, vitest(`packages/core`), 기존 `RecurrenceFormValue`(core `recurring/recurrenceForm.ts`) 재사용. 외부 라이브러리 없음.

**Spec:** `docs/superpowers/specs/2026-12-19-korean-quick-input-design.md` (승인됨 12-19)

## Global Constraints

- 파서는 순수 함수. 내부에서 `new Date()`·`Date.now()` 호출 금지, 기준 시각은 `now` 인자.
- 반환 `Date`는 로컬 기준. UTC 변환은 호출부 몫. `split("T")` 금지, 날짜 키는 로컬 `YYYY-MM-DD`(`recurrenceForm.ts`의 키 형식과 동일).
- 날짜 산술은 `new Date(y, m, d + n)` 형태(DST 날 24시간 가산 금지).
- 간격 반복("격주", "N일마다")은 인식하지 않는다. "자정"·"0시"·"오전 12시"는 인식하지 않는다(00:00은 "시간 정보 없음").
- 한글 단어 중간은 잡지 않는다("월급", "시간표", "5시간"에서 시/월 금지).
- `packages/core/reminders/`는 건드리지 않는다(squirrelfish). core는 `dist`를 git으로 추적: src 변경 시 `dist`도 같은 커밋 흐름에서 재빌드해 커밋. rebase에서 dist 충돌은 손으로 병합하지 말고 재빌드.
- 테스트: `now`는 헬퍼로 만들고 기대값은 `now`에서 계산. 절대 날짜 리터럴 기대값 금지. `TZ=America/New_York`에서도 통과.
- 커밋 메시지 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 커밋·push 직전 `git branch --show-current`로 브랜치 확인(`feat/korean-quick-input`). 서브에이전트에는 "hooks 우회 금지" 명시.

## Review Focus

1. "5시간 작업", "시간표 정리", "월급 정산" → 칩 0개, 제목 그대로. (Task 3·4 테스트)
2. "내일"만 입력 → 인식하지 않고 제목 "내일". 공백뿐인 입력·빈 문자열 → 제목 빈 값, 칩 없음, throw 없음. (Task 1)
3. 이번 주 월요일이 지난 수요일에 "이번 주 월요일 회의" → 칩 없음. DST 전환일·연말·윤년 2월 29일 "N일 뒤" 날짜 정확. (Task 2)
4. "매주 일 회의"(일요일)와 "매주 일요일"이 모두 일요일 weekly로 인식, "3일 뒤"와 혼동 없음. (Task 4)
5. 같은 종류 중복("내일 모레 회의")은 첫 일치만 칩, 둘째는 제목에 남음. 한글 조합 중 중간 상태("내ㅇ", "오후 3")는 throw 없이 부분 인식 없음. (Task 1·3)

---

## File Structure

`packages/core/src/quickInput/`
- `types.ts` — 공개 타입(`QuickInputKind`, `QuickInputToken`, `QuickInputOptions`, `QuickInputResult`)과 내부 `Rule`/`RuleMatch`
- `boundaries.ts` — 단어 경계 검사 헬퍼
- `engine.ts` — `createParser(rules)`: 일치 수집, 겹침·중복·`disabled` 정리, 제목 생성, resolve 호출
- `dateRules.ts`, `timeRules.ts`, `recurrenceRules.ts` — 종류별 규칙 표
- `resolve.ts` — 토큰 값 → `startAt`/`dueAt`/`recurrence`
- `labels.ts` — 칩 라벨 문자열
- `index.ts` — `parseQuickInput`(= `createParser(defaultRules)`)와 타입 export
- `__tests__/testNow.ts` — `makeNow` 헬퍼, `__tests__/*.test.ts`
- 수정: `packages/core/src/index.ts`에 `export * from "./quickInput";` 추가

공통 인터페이스(Task 1에서 정의, 이후 태스크가 소비):

```ts
export type QuickInputKind = "recurrence" | "date" | "time";
export interface QuickInputToken { kind: QuickInputKind; start: number; end: number; label: string }
export interface QuickInputOptions { disabled?: ReadonlySet<QuickInputKind>; baseDate?: Date }
export interface QuickInputResult {
  title: string; tokens: QuickInputToken[];
  startAt: Date | null; dueAt: Date | null; recurrence: RecurrenceFormValue | null;
}
// 내부
export type RuleValue =
  | { kind: "date"; date: Date; until: boolean }                 // 로컬 00:00 Date
  | { kind: "time"; hour: number; minute: number; until: boolean }
  | { kind: "recurrence"; type: "daily"|"weekly"|"monthly"; weekdays?: number[]; monthDay?: number; needsAnchor?: "weekday"|"monthDay" };
export interface RuleMatch { kind: QuickInputKind; start: number; end: number; value: RuleValue; label: string }
export interface Rule { kind: QuickInputKind; find(text: string, now: Date): RuleMatch[] }
```

---

### Task 1: 엔진과 타입, 테스트 헬퍼

**Files:**
- Create: `packages/core/src/quickInput/{types,boundaries,engine,index}.ts`, `__tests__/testNow.ts`, `__tests__/engine.test.ts`
- Modify: `packages/core/src/index.ts`

**Interfaces:**
- Produces: 위 공통 인터페이스, `createParser(rules: Rule[]): (text: string, now: Date, options?: QuickInputOptions) => QuickInputResult`, `isWordStart(text, i)`, `isWordEnd(text, i)`(앞 글자가 한글·영문·숫자면 시작 경계 아님, 뒤 글자가 한글·영문·숫자면 끝 경계 아님; 뒤에 "에"가 오면 끝 경계는 "에" 뒤로 본다는 규칙은 규칙 파일이 `absorbParticle(text, end)`로 처리 — 같은 파일에 export), `makeNow(opts?: { weekday?: number; month?: number; day?: number; hour?: number; minute?: number }): Date` (실제 오늘 이후 가장 가까운 조건 만족 날짜의 로컬 시각).
- resolve는 이 태스크에서 `resolveTokens` 자리표시 함수(항상 null 3개)로 두고 Task 5에서 채운다.

- [ ] **Step 1: 실패 테스트 `engine.test.ts`** — 가짜 규칙(`"내일"`을 date 일치로 반환하는 Rule)을 `createParser`에 주입해 검증:
  - 칩 있음: `title`이 일치 구간을 뺀 뒤 공백 정리("내일 보고서" → "보고서"), `tokens[0]` = `{kind, start:0, end:2, label}`.
  - 겹침: 길이 2·3 일치가 겹치면 3짜리만 남는다.
  - 같은 종류 둘: 첫 일치만 칩, 둘째 글자는 제목에 남는다("내일 모레 회의" → 제목 "모레 회의").
  - `disabled: new Set(["date"])` → 칩 없음, 제목 원문.
  - 제목이 빌 때("내일") → `tokens=[]`, 제목 "내일".
  - `""`, `"   "` → 제목 `""`, 칩 없음, throw 없음.
  - 반환 `tokens`는 `start` 오름차순.
- [ ] **Step 2: 실행해 실패 확인** — `cd packages/core && npx vitest run src/quickInput` → FAIL (모듈 없음)
- [ ] **Step 3: 구현** — `types.ts`, `boundaries.ts`, `engine.ts`(일치 수집 → 길이 내림차순·시작 오름차순으로 겹침 제거 → 종류별 첫 일치 → `disabled` 제외 → 제목이 비면 토큰 전부 버리고 원문 trim을 제목으로 → 토큰 `start` 정렬), `index.ts`(규칙 배열은 아직 비어 있음), `testNow.ts`, `packages/core/src/index.ts` export 추가.
- [ ] **Step 4: 통과 확인** — `npx vitest run src/quickInput` → PASS
- [ ] **Step 5: 커밋** — `feat(core): 빠른 입력 파서 엔진과 타입`

### Task 2: 날짜 규칙

**Files:** Create `dateRules.ts`, `labels.ts`(날짜 라벨부터), `__tests__/dateRules.test.ts`. Modify `index.ts`(규칙 등록).

**Interfaces:** Consumes: `Rule`, `RuleMatch`, `isWordStart/End`, `makeNow`. Produces: `dateRules: Rule[]`, `formatDateLabel(date: Date, word?: string, until?: boolean): string` — 규칙: 상대어("내일")는 `내일 · 12월 20일 (일)`, 그 외 `12월 25일 (금)`, `until`이면 앞에 `마감 · `.

- [ ] **Step 1: 실패 테스트** (기대 날짜는 `now`에서 `new Date(y, m, d + n)`으로 계산):
  - `오늘/내일/모레/글피` → +0/+1/+2/+3, `까지` 붙으면 `until: true`이고 일치 구간에 "까지" 포함, 뒤 "에"도 흡수("내일에").
  - `3일 뒤`, `3일 후` → +3. `0일 뒤`·`366일 뒤`는 일치 없음.
  - `금요일`: 오늘이 금요일이면 오늘, 아니면 가장 가까운 미래. 단일 글자 "금"만으로는 일치 없음("금 간 벽" 등).
  - `이번 주 월요일`: 이번 주(월~일) 안. 이미 지났으면 일치 없음. `다음 주 월요일` → 다음 주 월요일.
  - `12월 24일`: 올해, 이미 지났으면 내년. `2월 30일`·`13월 1일`은 일치 없음. 윤년 `2월 29일`: 올해가 윤년이 아니면 일치 없음(내년이 윤년이어도 연도 건너뛰기 없음).
  - 경계: "일요일정리"처럼 뒤가 한글이면 일치 없음, "내일부터"는 일치 없음.
  - DST 전환일(`makeNow({ month: 3, day: 8 })`가 속한 주) `+N일 뒤` 결과 시각이 여전히 로컬 00:00.
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** — 규칙 표(상대어, N일 뒤/후, 요일, 이번/다음 주 요일, N월 N일). 요일 상수는 `WEEKDAY_LABELS`(core `recurrenceForm.ts`) 재사용. 주의 계산은 월요일 시작.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(core): 빠른 입력 날짜 규칙`

### Task 3: 시간 규칙

**Files:** Create `timeRules.ts`, `__tests__/timeRules.test.ts`. Modify `labels.ts`(`formatTimeLabel(hour, minute): string` → `오후 3:00`/`오전 9:30`), `index.ts`.

**Interfaces:** Produces: `timeRules: Rule[]`. 규칙: Global Constraints와 스펙 "시간" 표.

- [ ] **Step 1: 실패 테스트**:
  - `오후 3시` → 15:00, `오전 9시 30분` → 9:30, `저녁 7시 반` → 19:30, `새벽 5시` → 5:00, `밤 11시` → 23:00, `아침 8시`·`낮 1시` → 8:00·13:00.
  - 접두어 없음: `3시` → 15:00, `9시` → 9:00, `12시` → 12:00(정오), `15:30`·`9:05` → 24시간제, `정오` → 12:00.
  - `오후 3시까지`·`3시에` → until 흡수/에 흡수.
  - 인식 안 함: `자정`, `0시`, `오전 12시`, `25시`, `10시 70분`, `5시간 작업`, `시간표`, `3시30`(분 없는 붙여쓰기는 "3시"만 일치하고 뒤 "30"이 숫자라 일치 없음).
  - 한글 조합 중간 상태 `오후 3`, `오후 3ㅅ` → 일치 없음, throw 없음.
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** — 시/분/반 정규식 + 시 값 정규화 함수 `to24Hour(prefix: string | undefined, hour: number): number | null`(범위 밖은 null).
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(core): 빠른 입력 시간 규칙`

### Task 4: 반복 규칙

**Files:** Create `recurrenceRules.ts`, `__tests__/recurrenceRules.test.ts`. Modify `labels.ts`(`formatRecurrenceLabel`), `index.ts`.

**Interfaces:** Produces: `recurrenceRules: Rule[]`; 값은 `RuleValue`의 recurrence 형태. 라벨: `매일`, `매주 월요일`, `매주 월·수·금`, `평일마다`, `주말마다`, `매달 15일`, 요일 없는 `매주`는 `매주`, 일 없는 `매달`은 `매달`.

- [ ] **Step 1: 실패 테스트**:
  - `매일` → daily. `매주 월`, `매주 월요일`, `매주 월수금`, `매주 월, 수` → weekly + 해당 weekdays(0=일). `매주 일 회의` → `[0]`.
  - `평일마다`·`평일` → `[1,2,3,4,5]`, `주말마다`·`주말` → `[0,6]`.
  - `매달 15일`·`매월 15일` → monthly monthDay 15. `매주`·`매달`만 → `needsAnchor: "weekday"` / `"monthDay"`.
  - `매주 월 9시 회의`에서 반복 일치는 "매주 월"까지, 시간 규칙은 "9시"(Task 3)를 따로 잡는다 — 통합은 Task 6.
  - 인식 안 함: `격주 화요일`, `2일마다`, `매일같이`(뒤가 한글), `평일에 쉬기`("평일"만으로도 일치하지만 "에"로 이어지면 일치 없음 — "평일마다"·문장 끝/공백 뒤 "평일"만 허용), `32일`.
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(core): 빠른 입력 반복 규칙`

### Task 5: startAt / dueAt / recurrence 합성

**Files:** Create `resolve.ts`, `__tests__/resolve.test.ts`. Modify `engine.ts`(자리표시 `resolveTokens` 교체).

**Interfaces:** Consumes: 토큰별 `RuleValue`, `options.baseDate`(기본 `now`의 날짜). Produces: `resolveTokens(matches: RuleMatch[], base: Date): { startAt: Date | null; dueAt: Date | null; recurrence: RecurrenceFormValue | null }`.

규칙(스펙 "startAt / dueAt 매핑"):
- 날짜만: 그 날 로컬 00:00. 시간만: `base`의 날짜 + 시각. 날짜+시간: 합침.
- `until`(까지)이 날짜·시간 중 어느 쪽에든 있으면 → `dueAt`에 합친 값, `startAt = null`. 없으면 → `startAt`. (스펙 보강: 날짜와 시간이 떨어져 있어도 한 할 일은 하나의 마감/시작만 가지므로 위와 같이 합친다. 스펙 문서에도 한 줄 반영.)
- 날짜·시간 없음 → 둘 다 `null`.
- 반복 있음: `startAt`은 항상 설정(`createRecurringTodo` 요구) = 날짜 없으면 `base` 00:00(시간 있으면 그 시각). 이때 날짜의 `until`은 종료일: `{ endType: "untilDate", endDate: <로컬 YYYY-MM-DD> }`, 그리고 `startAt`은 `base`. 시간의 `until`은 무시하고 시각으로만 쓴다. `dueAt`은 항상 `null`(회차가 덮어씀).
- `needsAnchor`: weekly면 시작일의 요일 `[startAt.getDay()]`, monthly면 시작일의 일.
- 종료일이 시작일보다 앞서면(`getRecurrenceValidationError` 기준) 반복의 종료 날짜 해석을 하지 않고 그 날짜 칩을 인식하지 않은 것으로 되돌린다(엔진이 해당 date 토큰 제거 후 재해석).
- 반환 `recurrence`는 `RecurrenceFormValue`(`type`, 필요 시 `weekdays`, `endType`, `endDate`)이고 기본 `endType: "indefinite", endDate: null`.

- [ ] **Step 1: 실패 테스트** (`parseQuickInput` 전체 파이프라인으로, `makeNow` 기준 계산):
  - `내일 오후 3시 보고서 제출` → `startAt` = 내일 15:00, `dueAt` null, 제목 "보고서 제출", 칩 2개.
  - `금요일까지 기획안` → `dueAt` = 그 금요일 00:00, `startAt` null.
  - `금요일 오후 3시까지` → `dueAt` = 금요일 15:00. `금요일까지 오후 3시`도 같은 값.
  - `오후 3시까지 보고`(날짜 없음) → `dueAt` = base 날짜 15:00. `baseDate`를 다른 날로 주면 그 날짜 기준.
  - 날짜·시간 없음 → 둘 다 null(예: "보고서 제출").
  - `매주 월 회의` → `recurrence.type === "weekly"`, `weekdays [1]`, `startAt` = base 00:00, `dueAt` null.
  - `매일 운동 <N월 N일>까지` → `endType "untilDate"`, `endDate`가 로컬 키, 시작일 = base. 종료일이 과거로 풀리는 입력은 종료일 칩 없음.
  - `매주 회의` → weekdays = [base 요일], `매달 회의` → 시작일의 일.
  - 모든 `Date` 결과가 로컬 기준(`getHours()` 확인)이며 `TZ=America/New_York`에서도 같은 기대값.
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** `resolveTokens`(날짜 키 헬퍼는 `recurrenceForm.ts`의 로컬 키 형식을 따르되 그 파일의 비공개 함수를 export하지 말고 `resolve.ts`에 같은 형식으로 작게 둔다).
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(core): 빠른 입력 시작·마감·반복 합성`

### Task 6: 통합 검증, dist, PR 1

**Files:** Create `__tests__/parseQuickInput.test.ts`. Modify `packages/core/dist/**`(빌드 산출물).

- [ ] **Step 1: 통합 테스트** — 스펙 예시와 경계 전부 (Review Focus 1~5 포함):
  - `매주 월 9시 팀 회의` → 반복 칩 `매주 월요일` + 시간 칩 `오전 9:00`, 제목 "팀 회의".
  - `12월 24일 저녁 7시 가족 저녁` → `startAt` = 12/24 19:00.
  - `내일 할 일 정리하기` → 날짜 칩 1개, `disabled: {"date"}` 시 제목 원문 그대로.
  - `격주 화요일 운동` → 반복 칩 없음, 날짜 칩 "화요일", 제목 "격주 운동".
  - `내일 모레 회의`, `내일`, `""`, `"   "`, `5시간 작업`, `월급 정산`, `시간표 정리`, `이번 주 월요일 회의`(수요일 기준) 등.
  - 같은 입력을 `TZ=America/New_York`·`Asia/Seoul`·`UTC`로 돌려 결과 동일.
- [ ] **Step 2: 전체 검증** — `cd packages/core && npx vitest run` 와 `TZ=America/New_York npx vitest run src/quickInput` → 전부 PASS. `npx tsc -p tsconfig.json --noEmit` → 오류 없음.
- [ ] **Step 3: 빌드** — `cd packages/core && npm run build`. `git status`로 `dist/quickInput/**`와 `dist/index.*`만 바뀌었는지 확인(reminders 쪽 dist 변경이 보이면 그 파일은 되돌리고 다시 빌드).
- [ ] **Step 4: 스펙 반영** — 스펙 문서 "startAt / dueAt 매핑"에 Task 5의 "떨어진 날짜·시간도 합침" 한 줄 추가.
- [ ] **Step 5: 브랜치 확인 후 커밋** — `git branch --show-current` → `feat/korean-quick-input` 확인, `feat(core): 한국어 빠른 입력 파서` 커밋.
- [ ] **Step 6: push·PR(`develop` 대상)은 `/ship-pr`로** — 사용자 확인 후. 관리자(tododo-69)에게 PR 생성 보고.

---

## Phase 2 — 입력창 연결 (이 계획의 범위 밖, 게이트 있음)

core 파서 PR이 병합된 뒤, 아래는 **별도 계획**으로 쓴다. 착수 조건: 웹은 jormungandr ① 병합 후(`quickInput`·`todayPage.tsx`가 겹침), 앱은 1.2.0.

- **번들 함정(필수):** client 런타임에서 `@tododo/core` 루트 import 금지. 루트가 todoApi(firestore)를 re-export해 초기 번들이 약 76kB 늘어난다. 웹 `QuickAddInput`은 `@tododo/core/dist/quickInput/index.js`처럼 하위 경로로 가져온다(theme이 이렇게 쓰는 방식을 따른다). 연결 후 번들 증분을 실측한다.
- 웹 `QuickAddInput`: 칩 영역(`aria-live`, ×=`<button>`, aria-label `날짜/시간/반복 인식 취소`, 포커스 입력창 복귀), `compositionstart/end` 동안 파싱 보류, 제출 시 반복이면 `useCreateRecurringTodo`, 아니면 `useCreateTodo`(날짜·시간 없으면 기존처럼 `startAt = dateKey 00:00`, `dueAt null`), "되돌린 칩 다시 켜기".
- 앱 `QuickAddInput`: 같은 동작. 조합 중 처리는 `onChangeText` 디바운스로 대체, ×는 44pt.
- `todoForm.tsx`(할 일 추가 모달)는 **범위 밖**(승인).
