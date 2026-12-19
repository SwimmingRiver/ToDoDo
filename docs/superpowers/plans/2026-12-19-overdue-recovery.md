# 밀린 일 회복 흐름 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 웹 `/todo` 남은 일을 시간 구간 한 줄 체크리스트로 바꾸고, 놓친 일을 "오늘로 옮기기"(실행 취소 포함)로 되살린다.

**Architecture:** 구간 분류는 순수함수 `buildListSections`에 두고 UI는 그 결과만 그린다. 옮기기는 순수 계산 함수 + 웹 `todoApi`의 batch 쓰기 + 이전 값을 쥐고 되쓰는 훅으로 나눈다. 알림 재예약은 기존 `useReminderRefresh`가 자동 처리하므로 건드리지 않는다.

**Tech Stack:** React 19, styled-components, TanStack Query, Firestore(`writeBatch`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-19-overdue-recovery-design.md`

## Global Constraints

- 새 데이터 필드 없음. 반복 회차는 옮기기 대상이 아니다(`recurrenceId`가 있으면 거부).
- 날짜는 UTC `Z` 문자열 저장, 비교·계산은 로컬. `split("T")[0]` 금지. 날짜 키는 `shared/utils/date.ts`의 `toDateKey`/`toDateKeyFromISO`.
- 테스트에 절대 날짜 금지: 시스템 시간 mock(`vi.setSystemTime`). 커밋 전 `TZ=America/New_York`에서도 실행. CI 등가: `VITE_FIREBASE_API_KEY= npx vitest run`.
- 문구는 해요체, 이모지 없음, 오류 문구에 장난 금지. 토큰은 기존 `brand.*`·`colors.*`만, 색 새로 만들지 않기.
- 건드리지 않는 것: 빠른 입력 파서(darter), 알림 문구(`features/reminders`, squirrelfish), `/today` 빠른 입력칸 구조, 완료 탭, 보드 보기(`ViewSwitch`).
- `@tododo/core` 루트 import 금지(`@tododo/core/dist/...` 하위 경로만).
- 브랜치 `feat/overdue-recovery`. push 직전 `git branch --show-current` 확인. 서브에이전트에는 "hooks 우회 금지"를 명시한다.
- PR 단위: PR1 = Task 1·2, PR2 = Task 3~7, 별도 = Task 8(랜딩), PR3(완료 순간)은 이 계획 밖.

## Review Focus

- 로컬 자정 직전·직후(23:59/00:00)에 옮기기 → 오늘 날짜 계산이 어제/내일로 밀리지 않는다(Task 4).
- DST 전환일에 시각 유지 옮기기 → 로컬 시각이 한 시간 밀리지 않는다(Task 4).
- 일요일에 `/todo`를 열면 "이번 주"가 비고 다음 주 일은 "나중에"로 간다(Task 1).
- 옮기기 쓰기가 일부만 성공했을 때 → 실패 토스트 + 목록 재조회로 실제 상태를 보인다(Task 5).
- 실행 취소 직전에 그 항목을 완료했다면 되쓰지 않는다(Task 5).
- 놓친 일이 0개일 때 "모두 옮기기" 머리 버튼이 아예 없다(Task 6).

---

### Task 1: 구간 분류 순수함수 (PR1-a)

**Files:**
- Create: `client/src/features/todo/utils/listSections.ts`
- Test: `client/src/features/todo/utils/__tests__/listSections.test.ts`

**Interfaces:**
- Produces:
  - `type ListSectionId = "overdue" | "today" | "thisWeek" | "later" | "undated"`
  - `interface ListSection { id: ListSectionId; title: string; todos: Todo[] }`
  - `buildListSections(todos: Todo[], now?: Date): ListSection[]` — 입력은 이미 `buildActiveSearchResult`를 거친 루트 목록. **비어 있지 않은 구간만** 위 id 순서로 반환. 구간 안 순서는 입력 순서(= 기존 `order`) 그대로.
  - 제목: 기한 지남 / 오늘 / 이번 주 / 나중에 / 날짜 없음.
- Consumes: `isTodoMissed`, `getDaysLeft`, `getMissedBaseDate`(`@/shared/utils/due`), `isDateInTodoRange`(`@/shared/utils/dateRange`), `toDateKey`(`@/shared/utils/date`).

- [ ] **Step 1: 실패하는 표 테스트 작성** — `vi.setSystemTime`으로 "수요일 낮"을 고정하고 상대 날짜로 픽스처를 만든다. 케이스: 마감 어제 → overdue / 마감 오늘 → today / 마감 내일·이번 주 일요일 → thisWeek / 다음 주 월요일 → later / 시작·마감 모두 null → undated / 시작 어제·마감 내일(기간이 오늘 걸침) → today / 시작만 어제(빠른 추가 항목) → overdue / 반복 대표가 지난 날짜(`recurrenceId` 있음, `overdueArchived` 없음) → today(overdue 아님) / 입력 순서 유지 / 빈 구간은 결과에 없음. 별도 케이스: 시스템 시간을 일요일로 바꾸면 내일 마감이 thisWeek이 아니라 later.
- [ ] **Step 2: 실행해 실패 확인** — `cd client && npx vitest run src/features/todo/utils/__tests__/listSections.test.ts` → FAIL(모듈 없음).
- [ ] **Step 3: `buildListSections` 구현.** 판정 순서: ① `isTodoMissed` → overdue ② 기준 날짜 없음 → undated ③ `diff = getDaysLeft(base, now)`; `diff <= 0` 이거나 `isDateInTodoRange(toDateKey(now), todo)` → today(지난 날짜 반복 대표 포함) ④ `diff <= (7 - now.getDay()) % 7` → thisWeek(일요일은 0이라 비게 된다) ⑤ 나머지 later.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 이어서 `TZ=America/New_York npx vitest run src/features/todo/utils/__tests__/listSections.test.ts` PASS.
- [ ] **Step 5: 커밋** — `feat(todo): 목록 시간 구간 분류 함수`.

---

### Task 2: 체크리스트 행 교체 (PR1-b)

**Files:**
- Create: `client/src/features/todo/components/todoChecklist.tsx`, `todoChecklist.styles.tsx`, `checklistRow.tsx`, `checklistRow.styles.tsx`
- Modify: `client/src/features/todo/components/todoList.tsx` (남은 일 탭 본문만; `ProjectCard` 목록을 `TodoChecklist`로 교체), `client/src/features/todo/components/__tests__/todoList.test.tsx`
- Test: `client/src/features/todo/components/__tests__/todoChecklist.test.tsx`, `checklistRow.test.tsx`

**Interfaces:**
- Consumes: Task 1 `buildListSections`, `ListSection`; 기존 `ProjectCardData`(`utils/projectUtils.ts`)의 `todo/childTodos/progress/subtaskInfo/overdueInfo/recurringMissedCount`.
- Produces:
  - `TodoChecklist` props: `{ sections: { section: ListSection; cards: ProjectCardData[] }[]; isProjectExpanded(id: string): boolean; highlightedChildIds?: ReadonlySet<string>; onOpen(todo: Todo): void; onToggleExpand(id: string): void; onEdit(todo: Todo): void; onDelete(id: string): void; onAddChild(parentId: string): void; sectionAction?: (section: ListSection) => ReactNode; rowAction?: (todo: Todo) => ReactNode }` — `sectionAction`/`rowAction`은 Task 6이 기한 지남 구간에 옮기기 버튼을 꽂는 자리다.
  - `ChecklistRow` props: 한 루트 카드 데이터 + 위 콜백 + `rowAction`. 한 줄: 상태 링(표시 전용, 22px) · 제목(상세 링크, 키보드 포커스 가능) · 메타(우선순위 `!`, 날짜·시각, 반복, 하위 진행 `1/4`, 반복이면 "N회 밀림") · 더보기 메뉴(수정·삭제·하위 추가, 기존 `projectCard.tsx`의 메뉴 동작 그대로).

- [ ] **Step 1: 실패하는 테스트 작성** — `todoChecklist.test.tsx`: 구간 머리에 제목과 개수가 보인다 / 빈 구간은 렌더되지 않는다 / 하위 할 일은 펼친 부모 아래에서만 보인다 / 검색 하이라이트 id가 하위 행에 표시된다. `checklistRow.test.tsx`: 제목 클릭이 `onOpen` 호출 / 더보기 메뉴의 수정·삭제·하위 추가가 각 콜백 호출 / 반복 회차는 하위 추가 항목이 비활성(반복 명세 I2) / 우선순위 높음에만 `!` / `rowAction`이 렌더됨.
- [ ] **Step 2: 실행해 실패 확인** — `npx vitest run src/features/todo/components/__tests__/todoChecklist.test.tsx src/features/todo/components/__tests__/checklistRow.test.tsx` → FAIL.
- [ ] **Step 3: `TodoChecklist`·`ChecklistRow` 구현.** 시각 기준은 로컬 `.impeccable/mocks/decision/checklist-note.html`(헤어라인 구분선만, 카드 테두리 없음, 구간 머리 13px 굵게+개수). 진행 링·도도·빠른 추가는 넣지 않는다. 링은 표시 전용(원탭 완료는 PR3). 터치 영역 44px.
- [ ] **Step 4: `todoList.tsx` 연결.** `projectCards`를 `buildListSections`의 구간별로 묶어 `TodoChecklist`에 넘긴다(필터·검색·펼침 상태 로직은 그대로 두고 렌더만 교체). 보드 보기·완료 탭·빈 상태·검색 빈 상태는 변경 없음. `todoList.test.tsx`의 `ProjectCard` 전제 단언을 구간·행 기준으로 고친다.
- [ ] **Step 5: 통과 확인** — `npx vitest run src/features/todo` PASS, `TZ=America/New_York`로 한 번 더, `VITE_FIREBASE_API_KEY= npx vitest run` 전체, `npx tsc -b`와 `npm run lint`.
- [ ] **Step 6: 브라우저 실측** — dev 서버에서 1440/390 폭, 라이트/다크로 구간·하위 펼침·검색 하이라이트를 스크린샷으로 확인(메모리 feedback-css-layout-empirical-verification). E2E 셀렉터가 `ProjectCard`에 의존하면 함께 고친다(`grep -rn "project-card\|ProjectCard" e2e`).
- [ ] **Step 7: 커밋 후 PR1 생성**(`/ship-pr`).

---

### Task 3: 토스트 action 버튼 (PR2 시작)

**Files:**
- Modify: `client/src/shared/ui/toast/toast.tsx`, `toastTypes.ts`, `toastContext.tsx`, `toast.styles.tsx`
- Test: `client/src/shared/ui/toast/__tests__/toast.test.tsx`

**Interfaces:**
- Produces: `ToastData.action?: { label: string; onClick: () => void }`; `ToastContextValue.showToast(type, title, message?, duration?, action?)`와 `success(title, message?, options?: { duration?: number; action?: ToastAction })`. 기존 호출은 그대로 동작해야 한다.
- 동작: action 버튼을 누르면 `onClick` 실행 후 해당 토스트를 닫는다. 버튼은 키보드로 도달 가능. 진행 막대 시간은 `duration`을 따른다.

- [ ] **Step 1: 실패하는 테스트 작성** — action 라벨이 보인다 / 클릭 시 `onClick` 호출 + `onClose(id)` 호출 / action 없으면 버튼 없음 / `ToastProvider`에서 `success("제목", "내용", { duration: 6000, action })` 후 6초 안엔 남고 지나면 사라진다(fake timers) / 기존 시그니처 호출은 변화 없음.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/shared/ui/toast`.
- [ ] **Step 3: 구현** — 위 시그니처대로 타입·컨텍스트·컴포넌트 확장. 버튼 스타일은 `CloseButton` 옆 텍스트 버튼, `colors`/`brand` 토큰만.
- [ ] **Step 4: 통과 확인** + `npx tsc -b`.
- [ ] **Step 5: 커밋** `feat(ui): 토스트에 action 버튼 추가`. 공용 파일이므로 PR2 안에서 첫 커밋으로 두고 ④ 담당(tododo-69 경유)에 알린다.

---

### Task 4: 옮기기 값 계산 순수함수

**Files:**
- Create: `client/src/features/todo/utils/moveToToday.ts`
- Test: `client/src/features/todo/utils/__tests__/moveToToday.test.ts`

**Interfaces:**
- Produces:
  - `interface MoveToTodayPatch { id: string; dueAt: string | null; startAt: string | null; prev: { dueAt: string | null; startAt: string | null } }`
  - `planMoveToToday(todos: Todo[], now?: Date): { patches: MoveToTodayPatch[]; skipped: string[] }` — `isTodoMissed`가 참인 항목만 `patches`. `recurrenceId`가 있거나 `getTodoDateValidationError(startAt, newDueAt)`가 오류면 `skipped`(id)에 넣는다.
- 규칙(스펙 4.1): `dueAt` 있음 → 오늘 로컬 날짜 + 원래 로컬 시각(시·분·초·밀리초 유지)을 UTC ISO로, `startAt` 그대로. `dueAt` 없고 `startAt`만 → `startAt` = 오늘 로컬 00:00 UTC ISO, `dueAt` null 유지.
- Consumes: `isTodoMissed`, `getTodoDateValidationError`(`./todoDateValidation`).

- [ ] **Step 1: 실패하는 표 테스트 작성** — 마감 있음(시각 18:30 유지, 날짜만 오늘) / 시작만 있음(오늘 00:00) / 기간 일정(startAt 불변) / 반복 회차는 `skipped` / 완료·`overdueArchived`는 patches에 없음 / `prev`가 원래 값 / 로컬 23:59와 00:00 `now`에서 오늘 날짜가 어제·내일로 밀리지 않음 / DST 전환일(`vi.setSystemTime`을 해당 연도의 미국 3월 둘째 일요일 직전·직후로, `TZ=America/New_York` 전용 케이스는 `process.env.TZ` 의존 없이 로컬 시각 getter로 단언) / 시작 > 새 마감 가공 입력은 `skipped`.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/features/todo/utils/__tests__/moveToToday.test.ts`.
- [ ] **Step 3: 구현.** 시각 유지는 `const d = new Date(dueAt); const next = new Date(now); next.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds())`.
- [ ] **Step 4: 통과 확인** — 기본 TZ와 `TZ=America/New_York` 둘 다.
- [ ] **Step 5: 커밋** `feat(todo): 오늘로 옮길 값 계산`.

---

### Task 5: 옮기기 batch 쓰기와 훅

**Files:**
- Modify: `client/src/features/todo/api/todoApi.ts`(`reorderTodos` 아래), `client/src/features/todo/api/index.ts`, `client/src/features/todo/hooks/index.ts`
- Create: `client/src/features/todo/hooks/useMoveTodosToToday.ts`
- Test: `client/src/features/todo/api/__tests__/`(기존 todoApi 테스트 옆 `moveTodos.test.ts`), `client/src/features/todo/hooks/__tests__/useMoveTodosToToday.test.tsx`

**Interfaces:**
- Consumes: Task 3 토스트 action, Task 4 `planMoveToToday`/`MoveToTodayPatch`.
- Produces:
  - `writeTodoDates(updates: { id: string; dueAt: string | null; startAt: string | null }[]): Promise<void>` — `userId` 확인(`getUserId()`), 500개 단위 `writeBatch`, 각 문서 `{ dueAt, startAt, updatedAt: now }`. 반복 문서 방어: 호출자가 이미 거른다(훅이 `recurrenceId` 항목을 넘기지 않음).
  - `useMoveTodosToToday(): { move(todos: Todo[]): Promise<void>; isPending: boolean }` — 내부에서 `planMoveToToday(todos)` → `writeTodoDates` → `["todos"]`·`["todoDetail"]` invalidate → 성공 토스트 `"${n}개를 오늘로 옮겼어요"`(1개면 제목 대신 개수 문구 그대로), 6초, action `{ label: "실행 취소", onClick: undo }`.
  - undo: 현재 캐시(`queryClient.getQueryData(["todos"])`)에서 해당 id가 `status === "done"`이면 건너뛰고, 나머지는 `prev` 값으로 `writeTodoDates`.
  - 실패: `toast.error("옮기지 못했어요", "잠시 후 다시 시도해 주세요")` + `["todos"]` invalidate(일부 청크만 쓰였을 때 실제 상태를 보이기 위해).
  - `isPending` 동안 `move` 재호출은 무시한다(더블클릭 가드).

- [ ] **Step 1: 실패하는 테스트 작성** — api: `writeBatch` mock으로 문서 수만큼 update·`updatedAt` 포함·501개면 batch 2회·0개면 commit 없음. 훅: 성공 시 invalidate + 토스트 action 존재 / action 실행 시 `prev`로 되쓰기 / 그 사이 완료된 항목은 되쓰지 않음 / 쓰기 실패 시 에러 토스트와 invalidate / pending 중 두 번째 `move` 무시 / 반복 회차만 넘기면 쓰기·토스트 없음.
- [ ] **Step 2: 실패 확인** — `npx vitest run src/features/todo/api src/features/todo/hooks/__tests__/useMoveTodosToToday.test.tsx`.
- [ ] **Step 3: 구현** — 위 시그니처대로. 기존 `useReorderTodos.ts`의 mutation·invalidate 패턴을 따른다.
- [ ] **Step 4: 통과 확인** + `npx tsc -b`.
- [ ] **Step 5: 커밋** `feat(todo): 오늘로 옮기기 쓰기와 실행 취소 훅`.

---

### Task 6: `/todo` 기한 지남 구간에 옮기기 버튼

**Files:**
- Create: `client/src/features/todo/components/moveToTodayButtons.tsx`
- Modify: `client/src/features/todo/components/todoList.tsx`(`TodoChecklist`의 `sectionAction`/`rowAction` 연결)
- Test: `client/src/features/todo/components/__tests__/moveToTodayButtons.test.tsx`, `todoList.test.tsx`

**Interfaces:**
- Produces: `RowMoveButton({ todo }: { todo: Todo })`(텍스트 "오늘로 옮기기", 44px 터치 영역, `aria-label`에 제목 포함) · `SectionMoveAllButton({ todos }: { todos: Todo[] })`("모두 오늘로 옮기기"). 둘 다 `useMoveTodosToToday().move` 호출, `isPending` 중 `disabled`.
- Consumes: Task 2 `sectionAction`/`rowAction`, Task 5 훅.

- [ ] **Step 1: 실패하는 테스트 작성** — 기한 지남 구간 행마다 버튼이 있고 클릭하면 그 todo만 `move` / 구간 머리 버튼은 구간 전체를 넘김 / 오늘·이번 주 등 다른 구간에는 버튼 없음 / 기한 지남이 0개면 머리 버튼 없음(구간 자체가 없음) / pending 중 disabled / 옮긴 뒤 캐시가 갱신되면 항목이 오늘 구간으로 이동.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현** — 구간 id가 `"overdue"`일 때만 `sectionAction`/`rowAction`이 값을 돌려준다. 머리 버튼은 꾸밈 없는 텍스트 버튼.
- [ ] **Step 4: 통과 확인** — 기본 TZ와 `TZ=America/New_York`, 전체 `VITE_FIREBASE_API_KEY= npx vitest run`.
- [ ] **Step 5: 커밋** `feat(todo): 기한 지남 구간 오늘로 옮기기`.

---

### Task 7: `/today` 놓친 일에도 옮기기

**Files:**
- Modify: `client/src/features/today/components/missedSection.tsx`(`TodayTodoItem` 옆 버튼과 머리 버튼), `client/src/features/today/components/__tests__/missedSection.test.tsx`(없으면 생성)
- 재사용: Task 6의 `RowMoveButton`·`SectionMoveAllButton`(`@/features/todo/components/moveToTodayButtons`, 배럴이 아니라 파일 직접 import)

**Interfaces:** `MissedSectionProps`는 변경 없음. 빠른 입력칸·`todayPage.tsx` 구조는 건드리지 않는다.

- [ ] **Step 1: 실패하는 테스트 작성** — 놓친 일 행마다 "오늘로 옮기기"가 보이고 클릭하면 `move`에 그 todo가 넘어간다 / 머리 버튼은 보이는 5개가 아니라 **전체** `todos`를 넘긴다 / 접힌 "N개 더 보기"와 공존 / 놓친 일 0개면 섹션 자체가 없음(기존 동작 유지).
- [ ] **Step 2: 실패 확인 → Step 3: 구현 → Step 4: 통과 확인**(`npx vitest run src/features/today`, `TZ=America/New_York`, `npx tsc -b`, lint).
- [ ] **Step 5: 브라우저 실측** — `/today`와 `/todo`에서 옮기기·실행 취소를 실제로 눌러 본다. 옮긴 뒤 알림 refresh 신호가 나가는지 Network에서 `/reminders/refresh` 확인, 시각이 이미 지난 항목은 알림이 안 간다는 점은 문구로 약속하지 않았는지 확인.
- [ ] **Step 6: E2E** — `e2e/`에 옮기기 골든 패스 1개 추가(밀린 일 시드 → 행 옮기기 → 오늘 구간 이동 → 실행 취소). 기존 헬퍼 `createTodo`는 마감 과거 날짜를 만들 수 있는지 확인하고 필요하면 시드 헬퍼를 보강.
- [ ] **Step 7: 문서·커밋·PR2** — 12-06 스펙(`docs/superpowers/specs/2026-12-06-today-quick-add-missed-design.md`) 비목표 줄에 "→ 2026-12-19 스펙에서 뒤집음" 주석 한 줄. PR 설명에 통계 기한 준수율 영향을 적는다. `/ship-pr`.

---

### Task 8: 랜딩 `pricingSection` 줄바꿈 2건 (독립 PR)

**Files:** `client/src/features/landing/components/pricingSection.tsx`, `__tests__/pricingSection.test.tsx`

- [ ] **Step 1:** 대상은 12-07 사용자 결정으로 확정됐다(390px 폭, 12-28 0시 이후 화면 기준): ① 앱 공개 후 안내 첫 줄 "웹 체험은 카드 등록 없이 시작하고, 끝나면 무료로 돌아가요"에서 "요" 한 글자만 다음 줄로 넘어간다. ② 그 아래 Notes의 "(환불 정책)" 링크가 "환불 정 / 책"으로 쪼개진다. 12-28 이후 화면은 Playwright clock으로 미리 띄워 수정 전 모습을 스크린샷으로 남긴다.
- [ ] **Step 2:** 두 곳을 의미 단위로 끊기도록 고친다(기존 줄바꿈 방식 `<br />`/`word-break: keep-all` 중 파일이 이미 쓰는 쪽 사용). 테스트는 문구가 유지되는지 확인.
- [ ] **Step 3:** 390/1440 스크린샷 비교 → 커밋 `fix(landing): 요금 섹션 모바일 줄바꿈` → 별도 PR.

---

## Self-Review

- **Spec coverage:** 5.1 구간 함수=Task 1, 5.2 행 교체=Task 2, 4.1 저장 값=Task 4, 4.2 알림(자동, 문구 약속 안 함)=Task 5·7 실측, 4.3 일괄·실행 취소·토스트 action·이중 제출=Task 3·5, 4.4 UI 위치=Task 6·7, 7 영향(통계·12-06 주석·반복 방어)=Task 4·5·7, 랜딩=Task 8. PR3(완료 순간)과 앱 이식은 스펙 비목표라 계획 밖.
- **타입 일관성:** `ListSection`(Task 1) → `TodoChecklist`(Task 2) → `sectionAction(section)`(Task 6). `MoveToTodayPatch`(Task 4) → `writeTodoDates`/`useMoveTodosToToday`(Task 5) → 버튼(Task 6·7).
- **스펙과 다르게 정한 점:** 행의 상태 링은 PR1에서 표시 전용(원탭 완료와 실행 취소는 PR3). 스펙 5.2는 링을 체크 가능으로 쓰지 않았고 PR3에서 완료 순간을 다루므로 충돌 없음.
