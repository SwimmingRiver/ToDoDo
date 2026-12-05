# 오늘 화면 빠른 등록 + 놓친 일 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 오늘 화면에서 제목만으로 "오늘 하기로 한 일"(시작일만, 마감 없음)을 빠르게 등록하게 한다. 오늘 날짜에는 놓친 일을 모아 보여 준다. 웹·앱 모두 같은 규칙으로 동작하게 한다.

**Architecture:** 날짜 판정은 웹·앱 각자의 `shared/utils/due.ts`에 같은 이름으로 둔다(`isTodoOverdue`와 같은 관례). 오늘 화면 데이터는 `useTodayTodos`가 섹션별 목록과 진행률을 계산해 넘기고, 화면은 날짜 종류(오늘/지난/미래)에 따라 섹션과 입력칸을 고른다. 새 데이터 필드·마이그레이션·Worker 변경은 없다.

**Tech Stack:** React 18 + styled-components + TanStack Query + Vitest(웹 `client/`), React Native(Expo) + Jest(앱 `mobile/`), Firestore.

**Spec:** `docs/superpowers/specs/2026-12-06-today-quick-add-missed-design.md`

## Global Constraints

- 시작 조건: #274(오늘 섹션 "남은 일")와 #275(추가 창 "마감일시"·"보통")가 develop에 병합된 뒤 `origin/develop`에서 브랜치를 딴다. 두 PR이 같은 파일을 고친다.
- 새 데이터 필드 금지. "오늘 하기로 한 일" = `startAt` 그날 로컬 00:00의 UTC ISO, `dueAt: null`, `priority: "medium"`.
- 날짜 키는 로컬 기준 `toDateKey`/`toDateKeyFromISO`로 구한다. ISO 문자열에 `split("T")[0]` 금지.
- 섹션 제목: 오늘 = "놓친 일"·"남은 일"·"완료", 지난 날짜 = "못 한 일"·"완료", 미래 날짜 = "남은 일"·"완료".
- 놓친 일은 오늘에만 보인다. 정렬은 최근 것부터이고, 5개를 넘으면 "N개 더 보기"로 접는다. 동작은 체크와 상세 이동뿐이다.
- 빠른 입력칸은 지난 날짜에서 숨긴다. 등록 뒤 칸을 비우고 포커스를 유지한다. 공백은 무시하고, 진행 중 중복 제출을 막고, 실패하면 제목을 남긴다.
- 문구는 해요체. 브랜드 색은 역할 토큰(client/CLAUDE.md)을 쓴다.
- 테스트는 시스템 시간을 mock한다(절대 날짜 픽스처 금지). 커밋 전 `TZ=America/New_York`로도 돌린다.
- 웹 검증: `cd client && npx tsc -b && npx eslint src && TZ=America/New_York VITE_FIREBASE_API_KEY= npx vitest run`
- 앱 검증: `cd mobile && npx tsc --noEmit && TZ=America/New_York npx jest`
- 서브에이전트는 git hooks를 우회하지 않는다(`--no-verify` 금지).

## Review Focus

1. **자정 경계**: 화면을 연 채로 자정을 넘기는 경우다. `today`는 렌더마다 `new Date()`로 계산하고, 메모이즈 의존성에 날짜 키를 넣어 어제 기준 판정이 남지 않게 한다. → Task 2 테스트에서 시간을 하루 앞당긴 뒤 다시 렌더해 놓친 일이 갱신되는지 확인한다.
2. **UTC보다 늦은 시간대**: 뉴욕에서 로컬 00:00 시작일은 UTC로 전날이 아니다. 판정이 로컬 날짜로 이뤄지는지 확인한다. → Task 1 표 테스트를 `TZ=America/New_York`로 돌린다.
3. **놓친 일 체크 직후 취소**: 완료 섹션에서 다시 체크를 풀면 doneAt이 지워지고 놓친 일로 돌아와야 한다. → Task 2 테스트.
4. **빠른 입력 연속 Enter**: 저장 중 Enter를 두 번 눌러도 1건만 생긴다. → Task 4 테스트(웹), Task 7 테스트(앱).
5. **이미 00:00 마감으로 저장된 기존 할 일**: 오늘 마감 00:00 항목은 놓친 일이 아니라 남은 일이다(마감 날짜가 오늘). → Task 1 표에 포함한다.

---

### Task 1: 웹 놓친 일 판정 함수

**Files:**
- Modify: `client/src/shared/utils/due.ts`
- Test: `client/src/shared/utils/__tests__/due.test.ts`(있으면 추가, 없으면 생성)

**Interfaces:**
- Produces:
  - `isPastDateTodo(todo: { startAt: string | null; dueAt: string | null }, now?: Date): boolean`. dueAt이 있으면 dueAt의 로컬 날짜가 오늘보다 이전인지 본다. 없으면 startAt의 로컬 날짜로 본다. 둘 다 없으면 false. 상태는 보지 않는다.
  - `isTodoMissed(todo: { status: Todo["status"]; startAt: string | null; dueAt: string | null; overdueArchived?: boolean }, now?: Date): boolean` = `status !== "done" && !overdueArchived && isPastDateTodo(todo, now)`
  - `getMissedBaseDate(todo): string | null`. 정렬·표시 기준 ISO(dueAt ?? startAt)를 돌려준다.
  - `getMissedLabel(todo, now?: Date): string`. 기준 날짜와 오늘의 차이가 1일이면 "어제", N일이면 "N일 전"을 돌려준다.

- [ ] **Step 1: 실패하는 표 테스트를 작성한다.** 시스템 시간은 `vi.setSystemTime(new Date(2026, 11, 6, 9, 0))`(로컬)로 고정하고, 날짜는 로컬 생성자로 만든 ISO를 쓴다.
  - `it.each` 표 `[설명, todo, isPastDateTodo, isTodoMissed]`
    - 마감 어제 23:00 → true / true
    - 마감 오늘 00:00 → false / false
    - 마감 내일 → false / false
    - 시작만 어제 00:00 → true / true
    - 시작만 오늘 00:00 → false / false
    - 시작 그저께 + 마감 내일 → false / false
    - 마감 어제 + status done → true / false
    - 마감 어제 + overdueArchived → true / false
    - 날짜 없음 → false / false
  - `getMissedLabel`: 마감 어제 → "어제", 시작만 3일 전 → "3일 전".
- [ ] **Step 2: 실패를 확인한다.** `cd client && npx vitest run src/shared/utils/__tests__/due.test.ts` → FAIL(함수 없음)
- [ ] **Step 3: 네 함수를 구현한다.** 날짜 차이는 기존 `getDaysLeft`를 재사용한다(`getDaysLeft(base) < 0`이면 지남, `-getDaysLeft(base)`이 N).
- [ ] **Step 4: 통과를 확인한다.** 같은 명령을 `TZ=America/New_York`로도 실행 → PASS
- [ ] **Step 5: 커밋한다.** `feat(client): 놓친 일 판정 함수(isPastDateTodo·isTodoMissed)`

### Task 2: 웹 useTodayTodos가 섹션과 진행률을 계산

**Files:**
- Modify: `client/src/features/today/hooks/useTodayTodos.ts`
- Test: `client/src/features/today/hooks/__tests__/useTodayTodos.test.ts(x)`(기존 파일에 추가)

**Interfaces:**
- Consumes: Task 1의 `isTodoMissed`, `isPastDateTodo`, `getMissedBaseDate`
- Produces: `UseTodayTodosResult`에 아래를 추가한다(기존 필드명은 유지).
  - `dateKind: "today" | "past" | "future"`. `toDateKey(new Date())`와 selectedDate를 비교한다.
  - `missedTodos: Todo[]`. dateKind가 today일 때만 채운다. `isTodoMissed`이면서 이미 selectedDate 범위(`isDateInTodoRange`)에 든 항목은 제외한다(중복 방지). getMissedBaseDate 내림차순.
  - `doneTodos`: today일 때 "오늘 끝낸 놓친 일"을 합친다. 조건은 `status === "done"`, `doneAt` 로컬 날짜 = 오늘, `isPastDateTodo`, `!overdueArchived`, 범위 밖. doneAt 내림차순.
  - `doneCount`/`totalCount`: today일 때 "오늘 끝낸 놓친 일" 수를 둘 다에 더한다. 안 끝낸 놓친 일은 더하지 않는다.

- [ ] **Step 1: 실패하는 테스트를 작성한다.** 시스템 시간을 고정하고 `useGetTodos`를 mock한다.
  - 오늘: 마감 어제 미완료 → `missedTodos`에 있고, inProgress·totalCount에는 없다.
  - 오늘: 마감 어제이고 오늘 doneAt인 완료 항목 → `doneTodos`에 있고, doneCount와 totalCount가 각각 +1.
  - 같은 항목의 doneAt이 어제면 → doneTodos에 없다.
  - 어제 선택: `dateKind === "past"`, `missedTodos`는 빈 배열.
  - 내일 선택: `dateKind === "future"`.
  - 자정 경계: 시간을 다음 날로 옮기고 rerender하면, 전날 시작만 있던 미완료 항목이 missedTodos에 들어온다.
- [ ] **Step 2: 실패를 확인한다.** `npx vitest run src/features/today/hooks` → FAIL
- [ ] **Step 3: 구현한다.** 오늘 키를 렌더마다 계산하고 `useMemo` 의존성에 넣는다.
- [ ] **Step 4: 통과를 확인한다.** TZ 두 가지로 실행 → PASS
- [ ] **Step 5: 커밋한다.** `feat(client): 오늘 화면 훅에 놓친 일·오늘 끝낸 놓친 일 계산`

### Task 3: 웹 오늘 화면 섹션 구성

**Files:**
- Modify: `client/src/features/today/components/todaySection.tsx`(title 타입을 `"놓친 일" | "남은 일" | "못 한 일" | "완료"`로)
- Create: `client/src/features/today/components/missedSection.tsx`(+ `.styles.tsx`)
- Modify: `client/src/features/today/pages/todayPage.tsx`, `client/src/features/guest/pages/guestTodayPage.tsx`(타입 변경에 따른 컴파일만 맞추고 동작은 그대로)
- Test: `client/src/features/today/components/__tests__/missedSection.test.tsx`, `client/src/features/today/pages/__tests__/todayPage.test.tsx`

**Interfaces:**
- Consumes: Task 2의 `dateKind`, `missedTodos`, Task 1의 `getMissedLabel`
- Produces: `MissedSection({ todos: Todo[]; selectedDate: string; onToggleDone: (todo: Todo) => void; onOpen: (todo: Todo) => void })`. 0개면 null을 돌려준다. 5개를 넘으면 처음 5개만 보이고, `"{n}개 더 보기"` 버튼으로 펼친다. 각 항목은 기존 `TodayTodoItem`을 쓰고, 오른쪽에 `getMissedLabel` 결과를 표시한다.

- [ ] **Step 1: 실패하는 테스트를 작성한다.**
  - `missedSection.test`: 0개면 아무것도 렌더하지 않는다. 7개면 항목 5개와 "2개 더 보기"가 보이고, 클릭하면 7개가 보인다. 마감 어제 항목에 "어제"가 보인다. 제목 heading은 "놓친 일".
  - `todayPage.test`:
    - 오늘이면 heading "놓친 일"·"남은 일"·"완료"
    - 어제를 선택하면 미완료 heading이 "못 한 일"이고 "놓친 일"은 없다.
    - 내일이면 "남은 일"
    - 놓친 일만 있고 오늘 항목이 0개면 빈 상태 문구가 보이지 않는다.
- [ ] **Step 2: 실패를 확인한다.** `npx vitest run src/features/today` → FAIL
- [ ] **Step 3: 구현한다.**
  - `todayPage`의 `hasTodos`에 missedTodos를 포함한다.
  - 미완료 섹션 제목은 dateKind가 past면 "못 한 일", 아니면 "남은 일"이다.
  - MissedSection은 TodayBody 맨 위(오늘일 때만)에 둔다.
  - 상대 날짜 표시 색은 기존 지난 일 배지 톤 중 덜 강한 것을 고른다.
- [ ] **Step 4: 통과를 확인한다.** 웹 검증 명령 전체 → PASS
- [ ] **Step 5: 커밋한다.** `feat(client): 오늘 화면에 놓친 일 섹션, 지난 날짜는 '못 한 일'`

### Task 4: 웹 빠른 입력칸과 오늘 화면 추가 창의 시작일

**Files:**
- Create: `client/src/features/today/components/quickAddInput.tsx`(+ `.styles.tsx`)
- Modify: `client/src/features/today/pages/todayPage.tsx`, `client/src/features/todo/components/todoForm/todoForm.tsx`(새 prop `initialStartAt?: string`)
- Test: `client/src/features/today/components/__tests__/quickAddInput.test.tsx`, `todayPage.test.tsx`, `todoForm.test.tsx`

**Interfaces:**
- Consumes: `useCreateTodo()`(`mutate(todo: Todo, { onSuccess, onError })`), `parseLocalDateOnly(dateKey)`, `useToast`
- Produces: `QuickAddInput({ dateKey: string })`. 제출하면 `createTodo.mutate({ title: title.trim(), description: "", priority: "medium", startAt: parseLocalDateOnly(dateKey).toISOString(), dueAt: null } as Todo, …)`를 호출한다.
  - 성공하면 칸을 비우고 포커스를 유지한다. 알림 안내나 토스트는 띄우지 않는다(입력 흐름을 끊지 않기 위해).
  - 실패하면 `toast.error("추가 실패", "할 일을 추가하지 못했어요. 다시 시도해 주세요")`를 띄우고 제목을 유지한다.
  - `mutate`가 진행 중이면 제출을 무시한다(ref 가드).
  - 입력 aria-label은 "빠른 할 일 추가", maxLength는 TodoForm 제목과 같은 값이다(없으면 체험 입력칸의 100).
  - `TodoForm`의 `initialStartAt`은 datetime-local 값 `${dateKey}T00:00`이고, 새 할 일의 `startAt` 기본값으로 쓴다.

- [ ] **Step 1: 실패하는 테스트를 작성한다.**
  - quickAddInput:
    - "장보기"+Enter → mutate가 1번 호출되고, payload의 `startAt === parseLocalDateOnly("2026-12-06").toISOString()`, `dueAt === null`, `priority === "medium"`이다. 칸이 비고 focus가 유지된다.
    - "   "+Enter → 호출 0번
    - mutate 진행 중 Enter 두 번 → 1번
    - onError → 칸에 제목이 남고 toast.error가 호출된다.
  - todayPage:
    - 오늘·내일에는 "빠른 할 일 추가" 입력이 있고, 어제에는 없다.
    - FAB로 연 TodoForm에 `initialStartAt="2026-12-06T00:00"`가 넘어가고 `initialDueAt`은 넘어가지 않는다.
  - todoForm: `initialStartAt`을 주고 제목만 넣어 저장하면 payload의 startAt이 그 값의 ISO이고 dueAt이 null이다.
- [ ] **Step 2: 실패를 확인한다.** → FAIL
- [ ] **Step 3: 구현한다.**
  - 입력칸은 WeekStrip·DailyProgress 아래, TodayBody 위에 두고 `dateKind !== "past"`일 때만 렌더한다.
  - todayPage에서 `initialDueAt` 전달을 지우고 `initialStartAt`을 넘긴다.
  - `initialDueAt` prop은 캘린더(`features/dashboard/components/calendar.tsx`)가 계속 쓰므로 남긴다.
- [ ] **Step 4: 통과를 확인한다.** 웹 검증 명령 → PASS
- [ ] **Step 5: 커밋한다.** `feat(client): 오늘 화면 빠른 입력칸, 추가 창은 시작일만 미리 채움`

### Task 5: 웹 추가 창 날짜 칸 펼침 + E2E

**Files:**
- Modify: `client/src/features/todo/components/todoForm/todoForm.tsx`(시작일시·마감일시 Input을 `DetailSection` 밖, 제목 아래로 옮긴다. 설명·우선순위·마감 알림·반복은 안에 남긴다)
- Modify: `client/e2e/utils/todo.ts`(`createTodo`가 "더보기"를 펼치지 않고 날짜를 넣게)
- Create: `client/e2e/authenticated/todayQuickAdd.spec.ts`
- Test: `todoForm.test.tsx`

- [ ] **Step 1: 실패하는 테스트를 작성한다.**
  - todoForm: "더보기"를 누르지 않은 상태에서 `getByLabelText`(또는 라벨 텍스트) "시작일시"·"마감일시" 입력이 보인다. 반복을 켜면(새 시리즈) 마감일시가 숨는 기존 동작은 유지된다.
  - E2E 골든 패스: `/today`에서 "빠른 할 일 추가"에 제목+Enter → 같은 화면 "남은 일"에 제목이 보인다. D-day 배지가 없다.
- [ ] **Step 2: 실패를 확인한다.** 단위 테스트 → FAIL. E2E는 로컬 브라우저가 없으면 CI에서 확인한다(PR 본문에 적는다).
- [ ] **Step 3: 구현한다.** 라벨과 Input의 연결(`htmlFor`/`id`)을 이번에 함께 넣어 테스트와 접근성을 맞춘다.
- [ ] **Step 4: 통과를 확인한다.** 웹 검증 명령 → PASS. 그리고 시작일만 있는 할 일이 웹 캘린더(`features/dashboard`)의 그 날짜에 보이는지 코드나 테스트로 확인한다. 안 보이면 고치지 말고 PR 본문과 최종 보고에 적는다(설계서 5절).
- [ ] **Step 5: 커밋한다.** `feat(client): 추가 창 날짜 칸을 더보기 밖으로` 후 웹 PR(develop 대상)을 올린다.

### Task 6: 앱 놓친 일 판정 함수

**Files:**
- Modify: `mobile/src/shared/utils/due.ts`
- Test: `mobile/src/shared/utils/__tests__/due.test.ts`(있으면 추가)

**Interfaces:**
- Produces: Task 1과 **같은 이름·시그니처·동작**(`isPastDateTodo`, `isTodoMissed`, `getMissedBaseDate`, `getMissedLabel`).

- [ ] **Step 1: Task 1의 표를 그대로 옮긴 실패 테스트를 작성한다.** jest fake timers의 `setSystemTime`을 쓴다.
- [ ] **Step 2: 실패를 확인한다.** `cd mobile && npx jest src/shared/utils` → FAIL
- [ ] **Step 3: 구현한다.**
- [ ] **Step 4: 통과를 확인한다.** `TZ=America/New_York`로도 실행 → PASS
- [ ] **Step 5: 커밋한다.** `feat(mobile): 놓친 일 판정 함수(웹과 동일)`

### Task 7: 앱 오늘 화면(훅·섹션·빠른 입력)

**Files:**
- Modify: `mobile/src/hooks/useTodayTodos.ts`(Task 2와 같은 결과 필드)
- Create: `mobile/src/shared/ui/quickAddInput/QuickAddInput.tsx`
- Modify: `mobile/src/screens/TodayScreen.tsx`
- Modify: `mobile/src/navigation/types.ts`(`TodoFormParams`에 `startAt?: string` 추가)
- Test: `mobile/src/hooks/__tests__/useTodayTodos.test.ts`, `mobile/src/screens/__tests__/TodayScreen.test.tsx`

**Interfaces:**
- Consumes: Task 6 함수, `useCreateTodo()`(`mutateAsync(fields: TodoFields)`)
- Produces:
  - `QuickAddInput({ dateKey: string })`. 제출하면 `{ title, description: "", priority: "medium", startAt: parseLocalDateOnly(dateKey).toISOString(), dueAt: null, parentId: null, order: 0 }`을 만든다. order는 기존 TodoFormScreen이 계산하는 방식을 따른다(구현자가 확인해 같게 맞춤). 키보드 `returnKeyType="done"`, `blurOnSubmit={false}`로 연속 입력을 지원한다. 가드와 실패 처리는 웹과 같다.
  - TodayScreen의 FAB는 `navigate("TodoForm", { startAt: parseLocalDateOnly(selectedDate).toISOString() })`로 바꾼다(dueAt 전달 제거).

- [ ] **Step 1: 실패하는 테스트를 작성한다.**
  - 훅: Task 2 테스트를 옮긴다.
  - 화면:
    - 섹션 제목이 날짜별로 "놓친 일"·"남은 일"·"못 한 일"·"완료"이다.
    - 놓친 일이 7개면 5개와 "2개 더 보기"가 보인다.
    - 어제에는 "빠른 할 일 추가" 입력이 없다.
    - 제출하면 mutate payload의 startAt·dueAt이 위 값이다.
    - FAB navigate 인자에 startAt이 있고 dueAt이 없다.
- [ ] **Step 2: 실패를 확인한다.** → FAIL
- [ ] **Step 3: 구현한다.** 놓친 일 목록은 웹 MissedSection과 같은 규칙으로 TodayScreen 안 섹션으로 둔다.
- [ ] **Step 4: 통과를 확인한다.** 앱 검증 명령 → PASS
- [ ] **Step 5: 커밋한다.** `feat(mobile): 오늘 화면 빠른 입력·놓친 일·날짜별 섹션 제목`

### Task 8: 앱 추가 창 날짜 칸 + 시작일 파라미터

**Files:**
- Modify: `mobile/src/screens/TodoFormScreen.tsx`
  - `route.params?.startAt`을 startAt 초기값으로 쓴다.
  - 시작일시·마감일시 `DateTimeField`를 "더보기" 밖으로 옮겨 항상 보이게 한다.
  - 라벨 "만료일시"를 "마감일시"로 바꾼다(웹과 통일).
  - `showMore` 초기값은 false로 단순화한다.
- Test: `mobile/src/screens/__tests__/TodoFormScreen.test.tsx`

- [ ] **Step 1: 실패하는 테스트를 작성한다.**
  - params `{ startAt }`로 열고 제목만 넣어 저장하면 mutate payload의 startAt이 그 값이고 dueAt이 null이다.
  - "더보기"를 누르지 않아도 "시작일시"·"마감일시"가 보인다.
  - 캘린더에서 넘어오는 `{ dueAt }` params는 지금처럼 dueAt을 채운다(회귀 방지).
- [ ] **Step 2: 실패를 확인한다.** → FAIL
- [ ] **Step 3: 구현한다.**
- [ ] **Step 4: 통과를 확인한다.** 앱 검증 명령 → PASS
- [ ] **Step 5: 커밋한다.** `feat(mobile): 추가 창 날짜 칸 펼침, 오늘 화면은 시작일만 전달` 후 앱 PR(develop 대상)을 올린다. 앱 반영은 1.1.0이다.

---

## 범위 밖으로 확인된 것 (사용자에게 보고)

- 캘린더 화면의 추가도 마감을 그날 00:00으로 미리 채운다(웹 `calendar.tsx` `initialDueAt`, 앱 `CalendarScreen.tsx:193`). 그래서 같은 D-day·알림 누락 문제가 있다. 설계서 범위("다른 화면 추가 창: 변경 없음") 밖이라 이번에는 건드리지 않고 별도 결정으로 올린다.
