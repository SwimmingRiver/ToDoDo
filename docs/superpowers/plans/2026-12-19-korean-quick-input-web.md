# 한국어 빠른 입력 — 웹 /today 연결 Implementation Plan (Phase 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 웹 `/today` 빠른 추가 입력창에 core의 `parseQuickInput`을 연결해, 알아본 날짜·시간·반복을 칩으로 보여 주고 ×로 종류별 인식을 취소할 수 있게 한다.

**Architecture:** 기존 `QuickAddInput`은 그대로 두고 (1) 파싱 결과를 저장용 payload로 바꾸는 순수 함수, (2) 칩 표시 컴포넌트, (3) 입력창 연결(IME·취소 상태·제출 분기) 세 조각으로 나눈다. core는 **하위 경로**로만 가져온다.

**Tech Stack:** React, styled-components, TanStack Query, vitest + Testing Library. core: `@tododo/core/dist/quickInput/index.js`(PR #333에서 병합됨).

**Spec:** `docs/superpowers/specs/2026-12-19-korean-quick-input-design.md` ("미리보기 UX", "접근성", "입력창 연결" 절). Phase 1 계획: `docs/superpowers/plans/2026-12-19-korean-quick-input.md`.

## Global Constraints

- client에서 `@tododo/core` **루트 import 금지**(루트가 todoApi/firestore를 re-export해 초기 번들 약 +76kB). `import { parseQuickInput } from "@tododo/core/dist/quickInput/index.js"` 형태만 쓴다(`startupMaintenance.ts`, `activeSearch.ts`와 같은 방식).
- IME 조합 중(`compositionstart`~`compositionend`)에는 파싱하지 않는다. 조합 중 Enter는 제출하지 않는다.
- 칩 × 버튼은 `<button type="button">`, `aria-label`은 `날짜 인식 취소` / `시간 인식 취소` / `반복 인식 취소`. 터치 영역 44px 이상(칩은 작게 보이되 버튼에 패딩/음수 마진으로 확보). 취소 후 포커스는 입력창으로 복귀.
- 입력이 바뀌면 꺼 둔 종류(`disabled`)를 모두 초기화한다. 입력창 글은 칩 때문에 바뀌지 않는다.
- 파서 호출: `parseQuickInput(text, new Date(), { baseDate: parseLocalDateOnly(dateKey), disabled })`. `new Date()`는 컴포넌트에서 호출하고 순수 함수 쪽에는 `now`를 인자로 넘긴다.
- 저장 시각은 `Date#toISOString()`으로 UTC 변환(`split("T")` 금지). 제목은 파싱 후 `result.title`, 최대 100자(원문 `maxLength={100}` 유지).
- 날짜·시간·반복이 하나도 인식되지 않으면 **현재 동작과 완전히 같다**: `startAt = 선택한 날짜 00:00`, `dueAt = null`, `useCreateTodo`. 기존 `quickAddInput.test.tsx` 7개 안팎 테스트는 그대로 통과해야 한다.
- 반복이 인식되면 `useCreateRecurringTodo`로 저장하고, `recurrence`는 client의 `toRecurrenceRule`(core 재export)로 변환. `reminderOffsetMinutes`는 현재 빠른 추가처럼 지정하지 않는다(사용자 기본 알림 설정을 따름).
- 테스트: 절대 날짜 리터럴 금지(시스템 시간 `vi.setSystemTime`으로 고정하고 기대값은 거기서 계산), `TZ=America/New_York`에서도 실행. `VITE_FIREBASE_API_KEY= npx vitest run`(CI 등가)로도 확인.
- `todoForm.tsx`(할 일 추가 모달)는 건드리지 않는다(스펙 범위 밖, squirrelfish와 겹침). core 소스는 이 PR에서 바꾸지 않는다(필요하면 별도 PR).
- 문구는 해요체. 커밋 끝에 `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. 푸시 직전 `git branch --show-current` 확인. 서브에이전트에는 "hooks 우회 금지" 명시.

## Review Focus

1. 한글 조합 중 중간 상태("내ㅇ", "오후 3")에서 칩이 깜빡이거나 예외가 나지 않는다. 조합 끝난 뒤 한 번에 파싱.
2. 칩을 ×로 끈 뒤 한 글자만 지워도/더해도 새로 파싱되고 끈 상태가 풀린다(입력 후 "되돌린 칩 다시 켜기"가 남지 않음).
3. 제출 연타·저장 중 재입력: 기존 `inFlightRef`와 "저장 중 새로 친 글은 지우지 않기" 동작이 유지된다(반복 저장 포함).
4. 반복+날짜("매일 운동 12월 31일까지")는 종료일로 저장되고 시작일은 선택한 날짜. 선택한 날짜가 아닌 날로 저장되면(예: 내일) 목록에서 사라져 보이므로 안내 토스트가 뜬다.
5. 인식 없는 입력, 공백만 입력, 100자 초과 붙여넣기, 칩이 많은 입력에서 레이아웃이 깨지지 않는다(모바일 폭 포함).

---

## File Structure

`client/src/features/today/`
- `utils/quickAddPayload.ts` — `toQuickAddRequest(result, dateKey)`: 파싱 결과 → `{ kind: "single" | "recurring"; todo: Todo; landingDateKey: string }` (순수 함수)
- `components/quickInputChips.tsx`, `quickInputChips.styles.tsx` — 칩 목록, ×, 되돌리기, 보조기기용 live 영역
- `components/quickAddInput.tsx` — 연결(상태: 원문, 파싱 기준 문구, `disabled`, 조합 여부)
- 테스트: `utils/__tests__/quickAddPayload.test.ts`, `components/__tests__/quickInputChips.test.tsx`, `components/__tests__/quickAddInput.test.tsx`(확장)

공통 인터페이스:

```ts
// utils/quickAddPayload.ts
export type QuickAddRequest =
  | { kind: "single"; todo: Todo; landingDateKey: string }
  | { kind: "recurring"; todo: Todo; landingDateKey: string };
export const toQuickAddRequest = (result: QuickInputResult, dateKey: string): QuickAddRequest;
// components/quickInputChips.tsx
interface QuickInputChipsProps {
  tokens: QuickInputToken[];            // core 타입
  hasDisabled: boolean;
  onCancel: (kind: QuickInputKind) => void;
  onRestore: () => void;
}
```

`landingDateKey`는 저장된 항목이 목록에서 보이게 될 날짜(로컬 `YYYY-MM-DD`, `toDateKey` 사용): 반복이면 `startAt`의 날짜, `dueAt`만 있으면 `dueAt`의 날짜, 그 외 `startAt`의 날짜.

---

### Task 1: 저장 payload 변환 (순수 함수)

**Files:** Create `utils/quickAddPayload.ts`, `utils/__tests__/quickAddPayload.test.ts`

**Interfaces:** Produces `toQuickAddRequest` (위). Consumes core `QuickInputResult`, client `toRecurrenceRule`, `parseLocalDateOnly`/`toDateKey`(`@/shared/utils/date`).

- [ ] **Step 1: 실패 테스트** — `parseQuickInput`을 실제로 호출해 기대값을 `now`에서 계산:
  - 인식 없음("장보기", dateKey=D) → `single`, `startAt === parseLocalDateOnly(D).toISOString()`, `dueAt === null`, `title "장보기"`, `priority "medium"`, `description ""`, `landingDateKey === D`.
  - "내일 오후 3시 보고서 제출" → `single`, `startAt` = 내일 15:00 ISO, `dueAt null`, 제목 "보고서 제출", `landingDateKey` = 내일 키.
  - "금요일까지 기획안" → `dueAt` = 그 금요일 로컬 00:00 ISO, `startAt null`.
  - "매주 월 회의" → `recurring`, `recurrence.type "weekly"`, `weekdays [1]`, `startAt` 설정, `dueAt null`.
  - "매일 운동 12월 31일까지"(`now`에서 상대 계산한 날짜) → `recurring`, `endType "untilDate"`, `endDate`가 로컬 키.
  - `toISOString()` 결과에 `split("T")`를 쓰지 않는 로컬 날짜 키 검증(TZ=America/New_York에서 늦은 밤 시각으로 1건).
- [ ] **Step 2: 실패 확인** — `cd client && npx vitest run src/features/today/utils`
- [ ] **Step 3: 구현** — `todo` 객체 모양은 기존 `quickAddInput.tsx`의 `useCreateTodo` payload와 동일하게(`as Todo`), `parentId`/`order` 처리는 기존 코드 그대로 따른다. 반복은 `recurrence: toRecurrenceRule(result.recurrence)`.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(today): 빠른 추가 파싱 결과를 저장용 요청으로 변환`

### Task 2: 칩 컴포넌트

**Files:** Create `components/quickInputChips.tsx`, `quickInputChips.styles.tsx`, `__tests__/quickInputChips.test.tsx`

**Interfaces:** Consumes `QuickInputToken`/`QuickInputKind` 타입(`@tododo/core/dist/quickInput/index.js`, `import type`). Produces `QuickInputChips`(위 props).

- [ ] **Step 1: 실패 테스트**:
  - 토큰 2개(date, time) → 라벨 텍스트 2개, 각각 `aria-label`이 `날짜 인식 취소`/`시간 인식 취소`인 버튼, 반복은 `반복 인식 취소`.
  - ×를 클릭하면 `onCancel("date")`; 키보드(Tab → Enter/Space)로도 취소된다.
  - `hasDisabled`가 true일 때만 `되돌린 칩 다시 켜기` 버튼이 보이고 클릭하면 `onRestore`.
  - 토큰이 없고 `hasDisabled`도 false면 아무것도 렌더하지 않는다(레이아웃 높이 0).
  - 칩 영역에 보조기기용 `aria-live="polite"` 요약(예: "날짜 내일 12월 20일, 시간 오후 3:00로 인식했어요")이 있고, 토큰이 없으면 비어 있다.
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — `colors`/`radius` 토큰은 `quickAddInput.styles.tsx`와 같은 방식(`@/styles/colors`, `@/styles/radius`). 칩 배경·글자색은 AA 대비를 만족하는 brand 토큰 조합(`colors.brand.tint` 계열 배경, `colors.brand.strong` 계열 글자)을 `colors.ts`에서 찾아 쓴다. 허용되지 않는 하드코딩 색상 금지. × 버튼은 시각 크기 28px 안팎 + 44px 터치 영역(음수 마진). live 영역은 `VisuallyHidden`(`@/shared`) 사용. 아이콘은 이미 쓰는 `lucide-react`의 `X`.
- [ ] **Step 4: 통과 확인**
- [ ] **Step 5: 커밋** — `feat(today): 빠른 입력 칩 컴포넌트`

### Task 3: QuickAddInput 연결

**Files:** Modify `components/quickAddInput.tsx`, `quickAddInput.styles.tsx`(칩 줄이 들어갈 컨테이너 레이아웃), `__tests__/quickAddInput.test.tsx`

**Interfaces:** Consumes Task 1·2. 상태 규칙: `text`(원문), `parsedText`(마지막으로 조합이 끝난 문구), `disabled: Set<QuickInputKind>`, `composingRef`. `useMemo`로 `parseQuickInput(parsedText, now, ...)`.

- [ ] **Step 1: 실패 테스트** (기존 `vi.mock("@/features/todo/hooks")`에 `useCreateRecurringTodo` 추가, 시스템 시간은 `vi.setSystemTime`으로 고정):
  - "내일 오후 3시 보고서 제출" 입력 → 칩 2개 + 입력창 값은 그대로, Enter → `createTodo`가 제목 "보고서 제출", `startAt` 내일 15:00으로 호출. 입력창은 비워지고 포커스 유지.
  - 날짜 칩 × → 칩이 사라지고 Enter 시 제목이 "내일 보고서 제출"(날짜 텍스트 복원), `startAt`은 선택한 날짜로. 그 뒤 글자 하나를 더 입력하면 "되돌린 칩 다시 켜기"가 사라진다.
  - `compositionstart` 중에는 칩이 갱신되지 않고, `compositionend` 후 한 번에 반영. 조합 중 Enter는 제출하지 않는다.
  - "매주 월 회의" → `createRecurringTodo`가 호출되고 `createTodo`는 호출되지 않는다. 반복 저장 실패 시 기존과 같은 `추가 실패` 토스트.
  - 인식 없음 입력은 기존 7개 테스트와 동일하게 동작(회귀 방지).
  - 저장된 `landingDateKey`가 선택한 날짜와 다르면 성공 후 안내 토스트(예: `12월 20일 (일)에 추가했어요`), 같으면 토스트 없음.
  - 저장 중 새로 친 글은 지우지 않는다(반복 저장 경로에서도).
- [ ] **Step 2: 실패 확인**
- [ ] **Step 3: 구현** — 제출 분기는 `toQuickAddRequest(result, dateKey)`의 `kind`로 `createTodo`/`createRecurringTodo` 선택, 두 경로 모두 기존 `inFlightRef` 가드와 `onSuccess` 비우기 규칙을 공유하는 하나의 함수로 둔다(중복 금지). 안내 토스트 문구는 `landingDateKey`를 `M월 D일 (요일)` 형식으로(core의 `WEEKDAY_LABELS`가 필요하면 `@tododo/core/dist/recurring/index.js`에서 가져오고, 이미 쓰는 클라이언트 날짜 포맷 유틸이 있으면 그것을 우선). 칩 취소는 `setDisabled(new Set([...disabled, kind]))` 후 입력창에 포커스.
- [ ] **Step 4: 통과 확인** — `cd client && npx vitest run src/features/today` 및 `TZ=America/New_York`
- [ ] **Step 5: 커밋** — `feat(today): 빠른 추가에 날짜·시간·반복 칩 연결`

### Task 4: 번들·접근성·화면 검증

**Files:** 코드 변경 없음(필요하면 Task 3 파일 보정). 결과는 PR 본문에 기록.

- [ ] **Step 1: 번들 증분 실측** — 기존 방식(`worktree` 비교 빌드 + esbuild 프로브)으로 `develop` 대비 초기 번들(gzip) 증가량을 잰다. 루트 import가 섞이지 않았는지(`firebase/firestore` 청크 증가 없음) 함께 확인. 수치를 PR 본문에 적는다. 기준은 사용자 판단이므로 수치만 보고하고 임의로 줄이거나 지연 로딩으로 바꾸지 않는다.
- [ ] **Step 2: 정적 검증** — `cd client && npx tsc -b && npx eslint src/features/today && VITE_FIREBASE_API_KEY= npx vitest run src/features/today`.
- [ ] **Step 3: 실제 화면 확인** — 로컬 에뮬레이터로 `/today`(데스크톱 폭·모바일 폭)에서 "내일 오후 3시 보고서 제출", "금요일까지 기획안", "매주 월 회의", "내일 할 일 정리하기"(날짜 칩 × → 제목 복원)를 입력해 스크린샷으로 레이아웃(칩 줄바꿈, ×·되돌리기 크기, 포커스 링)을 확인한다. 한글 IME 입력은 실제 브라우저에서 한 번 직접 확인.
- [ ] **Step 4: 결과를 PR 본문에 정리하고 `/ship-pr`** (사용자 확인 후).

---

## 앱(1.2.0) 후속

앱 `mobile/src/shared/ui/quickAddInput/QuickAddInput.tsx`는 이 계획 범위가 아니다. 웹 병합 후 같은 방식(조합 중 파싱 보류는 `onChangeText` 디바운스, ×는 44pt, `accessibilityLabel`)으로 별도 계획을 쓴다.

## 사용자 검토가 필요한 결정(내 제안)

- 알림: 빠른 추가로 만든 일은 지금처럼 알림을 따로 지정하지 않고 사용자 기본 설정을 따른다(마감·반복이 생겨도 모달처럼 알림 선택 UI를 열지 않음).
- 날짜가 선택한 날과 다르게 저장될 때(예: "내일 …"을 오늘 화면에서 입력) 성공 토스트로 `12월 20일 (일)에 추가했어요`를 한 번 보여 준다. 같은 날이면 지금처럼 조용히 비운다.
- 칩은 입력창 바로 아래 한 줄(줄바꿈 허용)에 둔다. 시안의 "추가하면 이렇게 저장돼요" 미리보기 카드는 넣지 않는다(칩만).
