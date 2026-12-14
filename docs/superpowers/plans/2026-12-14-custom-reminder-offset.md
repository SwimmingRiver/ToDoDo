# 마감 알림 시점 직접 입력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 할 일별 마감 알림을 프리셋 외에 "N분/시간/일 전"으로 직접 입력할 수 있게 한다(웹·앱).

**Architecture:** 저장 필드 `reminderOffsetMinutes`(분 정수)는 그대로 두고 core의 허용 범위만 0~10080으로 넓힌다. 입력 해석·검증·표시 문구는 core 헬퍼 하나로 모아 웹 폼과 앱 화면이 함께 쓴다. 예약(reminder-proxy)·rules·반복은 변경 없음.

**Tech Stack:** TypeScript, `@tododo/core`(vitest, dist 커밋), 웹 React + react-hook-form(vitest), 앱 React Native(jest + RNTL 14).

**Spec:** `docs/superpowers/specs/2026-12-14-custom-reminder-offset-design.md`

## Global Constraints

- 저장 값: 정수 0~10080분 | "off" | null. 직접 입력 범위 1~10080분(7일). 단위별 최대: 분 10080 / 시간 168 / 일 7.
- 프리셋 `REMINDER_OFFSETS = [0, 10, 30, 60, 1440]`의 라벨·본문·도도 문구는 지금과 글자 하나 다르지 않게 유지.
- 비프리셋 표시: 1440 배수 → "N일", 60 배수 → "N시간", 그 외 → "N분". 라벨 `"{X} 전"`, 본문 `"{X} 후 마감이에요"`.
- 설정 화면 "기본 알림"은 프리셋만(직접 입력 없음). firestore.rules 변경 없음.
- UI 문구는 해요체. 오류 문구: `"알림 시점은 1분 전부터 7일 전 사이로 입력해 주세요"`.
- 마감이 없어 알림 칸이 비활성이면(반복도 아님) 직접 입력 값은 검증하지 않고 null로 저장(기존 규칙).
- core 소스를 바꾸면 `npm run build -w packages/core`(또는 `cd packages/core && npm run build`)로 dist를 재생성해 함께 커밋.
- 커밋 hook을 우회하지 않는다(`--no-verify` 금지). 포그라운드·유한 명령만 실행.

## Review Focus

1. 입력 "1.5", " 2 ", "007", "", "0", "-3" → 소수·음수·0·빈 값은 오류, 공백은 trim, 앞자리 0은 7로 허용. (Task 1 테스트)
2. 저장된 1440은 "하루 전" 프리셋으로, 2880은 직접 입력 "2 / 일"로 열린다. (Task 1 `toReminderChoice`/`offsetToCustom`, Task 2·3 UI 테스트)
3. 직접 입력 값(120)이 있는 할 일을 열고 아무것도 안 건드리고 저장 → 120 유지. (Task 2·3)
4. "직접 입력"을 골랐다가 칸을 비운 채 마감일을 지우고 저장 → 오류 없이 null 저장. (Task 2·3)
5. "직접 입력"에서 프리셋으로 다시 바꾸면 남아 있는 직접 입력 칸 값은 무시된다. (Task 2·3)

---

### Task 1: core — 범위 확장, 직접 입력 헬퍼, 문구 대체

**Files:**
- Modify: `packages/core/src/reminders/index.ts`
- Modify: `packages/core/src/reminders/message.ts:43,120`
- Test: `packages/core/src/reminders/__tests__/reminders.test.ts`, `packages/core/src/reminders/__tests__/message.test.ts`
- Rebuild: `packages/core/dist/**`

**Interfaces:**
- Produces (모두 `packages/core/src/reminders/index.ts`에서 export):
  - `type ReminderPresetOffset = (typeof REMINDER_OFFSETS)[number]`
  - `type ReminderOffsetMinutes = number` (기존 이름 유지, 넓힘)
  - `const MAX_REMINDER_OFFSET_MINUTES = 10080`
  - `type ReminderUnit = "minute" | "hour" | "day"`
  - `const REMINDER_UNIT_OPTIONS: { value: ReminderUnit; label: string }[]` — `[{minute,"분"},{hour,"시간"},{day,"일"}]`
  - `const CUSTOM_REMINDER_CHOICE = "custom"`
  - `const CUSTOM_REMINDER_ERROR = "알림 시점은 1분 전부터 7일 전 사이로 입력해 주세요"`
  - `interface CustomReminderInput { amount: string; unit: ReminderUnit }`
  - `const DEFAULT_CUSTOM_REMINDER: CustomReminderInput = { amount: "", unit: "minute" }`
  - `isPresetOffset(value: number): value is ReminderPresetOffset`
  - `customToOffset(input: CustomReminderInput): number | null` — trim 후 `/^\d+$/`만 허용, 분 환산 결과 1~10080이 아니면 null
  - `offsetToCustom(minutes: number): CustomReminderInput` — 나눠떨어지는 가장 큰 단위(일→시간→분)
  - `resolveReminderChoice(choice: string, custom: CustomReminderInput): { ok: true; value: ReminderSetting | null } | { ok: false; error: string }` — choice가 `"custom"`이면 `customToOffset`, null이면 `{ok:false, error: CUSTOM_REMINDER_ERROR}`; 그 외는 `parseReminderSetting(choice)`
  - `toReminderChoice(value)`: 유효한 비프리셋 숫자 → `"custom"` (그 외 기존 동작)
  - `isReminderSetting(value)`: `"off"` 또는 `Number.isInteger` && 0~10080
  - `reminderSettingLabel` / `reminderBody`: 비프리셋은 Global Constraints 형식

- [ ] **Step 1: 실패 테스트 작성** (`reminders.test.ts`에 추가)

```ts
describe("직접 입력 범위", () => {
  it("isReminderSetting은 0~10080 정수와 off만 허용한다", () => {
    expect(isReminderSetting(120)).toBe(true);
    expect(isReminderSetting(10080)).toBe(true);
    expect(isReminderSetting(10081)).toBe(false);
    expect(isReminderSetting(1.5)).toBe(false);
    expect(isReminderSetting(-1)).toBe(false);
  });
  it("customToOffset", () => {
    expect(customToOffset({ amount: "2", unit: "hour" })).toBe(120);
    expect(customToOffset({ amount: " 3 ", unit: "day" })).toBe(4320);
    expect(customToOffset({ amount: "007", unit: "minute" })).toBe(7);
    expect(customToOffset({ amount: "7", unit: "day" })).toBe(10080);
    for (const amount of ["", "0", "1.5", "-3", "abc"]) expect(customToOffset({ amount, unit: "minute" })).toBeNull();
    expect(customToOffset({ amount: "8", unit: "day" })).toBeNull();
    expect(customToOffset({ amount: "169", unit: "hour" })).toBeNull();
  });
  it("offsetToCustom은 나눠떨어지는 가장 큰 단위를 쓴다", () => {
    expect(offsetToCustom(2880)).toEqual({ amount: "2", unit: "day" });
    expect(offsetToCustom(120)).toEqual({ amount: "2", unit: "hour" });
    expect(offsetToCustom(90)).toEqual({ amount: "90", unit: "minute" });
  });
  it("toReminderChoice: 프리셋은 그대로, 비프리셋은 custom", () => {
    expect(toReminderChoice(1440)).toBe("1440");
    expect(toReminderChoice(2880)).toBe("custom");
    expect(toReminderChoice(20000)).toBe("default");
  });
  it("라벨·본문: 프리셋은 기존 그대로, 비프리셋은 단위 문구", () => {
    expect(reminderSettingLabel(1440)).toBe("하루 전");
    expect(reminderBody(1440)).toBe("내일 이 시간에 마감이에요");
    expect(reminderSettingLabel(120)).toBe("2시간 전");
    expect(reminderBody(2880)).toBe("2일 후 마감이에요");
    expect(reminderBody(90)).toBe("90분 후 마감이에요");
  });
  it("resolveReminderChoice", () => {
    expect(resolveReminderChoice("custom", { amount: "2", unit: "hour" })).toEqual({ ok: true, value: 120 });
    expect(resolveReminderChoice("custom", { amount: "", unit: "hour" })).toEqual({ ok: false, error: CUSTOM_REMINDER_ERROR });
    expect(resolveReminderChoice("30", { amount: "junk", unit: "day" })).toEqual({ ok: true, value: 30 });
    expect(resolveReminderChoice("default", DEFAULT_CUSTOM_REMINDER)).toEqual({ ok: true, value: null });
  });
});
```

`message.test.ts`에 추가:

```ts
it("비프리셋 오프셋은 시점 문구 대신 reminderBody로 대체한다", () => {
  expect(buildReminderMessage({ situation: "none", days: null, offset: 120, seed: "t" })).toBe("2시간 후 마감이에요");
  expect(buildReminderMessage({ situation: "notStarted", days: null, offset: 120, seed: "t" })).toMatch(/ 2시간 후 마감이에요$/);
});
```

- [ ] **Step 2: 실패 확인** — `cd packages/core && npx vitest run src/reminders` → 새 테스트 FAIL(미정의 export).

- [ ] **Step 3: 구현** — Interfaces대로 `index.ts` 수정. `message.ts`의 `REMINDER_TIMING_LINES` 타입은 `Record<ReminderPresetOffset, readonly string[]>`, `buildReminderMessage`는 `isPresetOffset(offset) ? REMINDER_TIMING_LINES[offset] : []`로 후보를 고른다(빈 후보면 기존 `?? reminderBody` 경로).

- [ ] **Step 4: 통과 확인** — `cd packages/core && npx vitest run` 전체 PASS. 이어서 `npm run build`.

- [ ] **Step 5: 소비처 타입·테스트 확인** — `cd reminder-proxy && npm run typecheck && npm test` PASS(코드 변경 없어야 정상; 실패 시 `as ReminderOffsetMinutes` 캐스트 등 최소 수정). `cd client && npx tsc -b` PASS.

- [ ] **Step 6: 커밋** — `feat(core): 마감 알림 시점 직접 입력 범위와 헬퍼` (src + dist + 테스트).

---

### Task 2: 웹 할 일 폼 — "직접 입력" 옵션

**Files:**
- Modify: `client/src/features/todo/components/todoForm/todoForm.tsx` (폼 타입 `:65`, defaultValues `:90-101`, onSubmit `:263`, 알림 select `:498-512`)
- Modify: `client/src/features/reminders/utils/reminderChoice.ts` (Task 1 헬퍼 re-export)
- Test: `client/src/features/todo/components/todoForm/__tests__/todoForm.test.tsx`

**Interfaces:**
- Consumes: Task 1의 `CUSTOM_REMINDER_CHOICE`, `REMINDER_UNIT_OPTIONS`, `DEFAULT_CUSTOM_REMINDER`, `offsetToCustom`, `resolveReminderChoice`, `toReminderChoice`.
- Produces: `TodoFormData`에 `reminderAmount?: string`, `reminderUnit?: ReminderUnit`.

- [ ] **Step 1: 실패 테스트 작성** (기존 "마감 알림 선택" describe의 패턴·mock을 따른다)
  - `직접 입력에 2시간을 넣으면 reminderOffsetMinutes: 120으로 생성한다` — select에서 "직접 입력" 선택 → 숫자 칸(라벨 "알림 시점 숫자") "2", 단위(라벨 "알림 시점 단위") "시간" → 추가 → create 호출 인자 `reminderOffsetMinutes: 120`, `reminderAmount`/`reminderUnit` 키 없음.
  - `직접 입력을 비운 채 저장하면 오류 토스트를 띄우고 저장하지 않는다` — toast.error("입력 확인", CUSTOM_REMINDER_ERROR), create 미호출.
  - `저장된 2880은 직접 입력 2 / 일로 열린다` — 편집 모드 todo `{dueAt, reminderOffsetMinutes: 2880}` → select 값 "custom", 숫자 칸 "2", 단위 "day".
  - `직접 입력 값이 있는 할 일을 그대로 저장하면 값을 유지한다` — 120 → update 인자 `reminderOffsetMinutes: 120`.
  - `직접 입력을 비운 채 마감일을 지우고 저장하면 오류 없이 null로 저장한다`.
  - `직접 입력 후 프리셋으로 바꾸면 그 프리셋으로 저장한다` — 직접 입력 "5" 입력 → "1시간 전" 선택 → 60.

- [ ] **Step 2: 실패 확인** — `cd client && npx vitest run src/features/todo/components/todoForm` → 새 테스트 FAIL.

- [ ] **Step 3: 구현**
  - select의 프리셋 옵션 뒤에 `<option value="custom">직접 입력</option>`.
  - `reminder === "custom"`이고 알림 칸이 활성일 때만 한 줄에 숫자 input(`type="text" inputMode="numeric"`, aria-label "알림 시점 숫자", `register("reminderAmount")`) + 단위 `Select`(aria-label "알림 시점 단위", `REMINDER_UNIT_OPTIONS`) + "전" 텍스트. 기존 `Select`/`Input` 스타일 재사용, 새 색·간격 값 하드코딩 금지(토큰 사용).
  - defaultValues: 편집 시 choice가 custom이면 `offsetToCustom(todo.reminderOffsetMinutes)`, 아니면 `DEFAULT_CUSTOM_REMINDER`.
  - onSubmit: `reminderAmount`/`reminderUnit`도 `fields`에서 빼고, 알림 활성(`isRecurring || dueAtIso`)일 때만 `resolveReminderChoice` 호출 → `ok:false`면 `toast.error("입력 확인", error)` 후 return. 비활성이면 null.

- [ ] **Step 4: 통과 확인** — `cd client && npx vitest run src/features/todo` PASS, `TZ=America/New_York npx vitest run src/features/todo` PASS, `npm run lint` PASS.

- [ ] **Step 5: 브라우저 확인** — `cd client && npm run dev`로 360px·데스크톱 폭에서 직접 입력 줄이 넘치지 않는지 확인(스크린샷).

- [ ] **Step 6: 커밋** — `feat(client): 마감 알림 직접 입력`.

---

### Task 3: 앱 — ReminderField "직접 입력" 칩과 입력 줄

**Files:**
- Modify: `mobile/src/shared/ui/reminderField/ReminderField.tsx`
- Modify: `mobile/src/screens/TodoFormScreen.tsx` (state `:51`, 저장 `:91`)
- Modify: `mobile/src/screens/TodoDetailScreen.tsx` (state `:110,129`, 저장 `:193`)
- Test: `mobile/src/screens/__tests__/TodoFormScreen.test.tsx`, `mobile/src/screens/__tests__/TodoDetailScreen.test.tsx`

**Interfaces:**
- Consumes: Task 1의 `CUSTOM_REMINDER_CHOICE`, `REMINDER_UNIT_OPTIONS`, `DEFAULT_CUSTOM_REMINDER`, `CustomReminderInput`, `offsetToCustom`, `resolveReminderChoice`.
- Produces: `ReminderFieldProps`에 `custom: CustomReminderInput`, `onCustomChange: (next: CustomReminderInput) => void` 추가. `ReminderChips`·`NotificationsScreen`(기본 알림)은 변경 없음.

- [ ] **Step 1: 실패 테스트 작성** (RNTL 14: `fireEvent`는 반드시 `await`)
  - TodoFormScreen: `직접 입력 2시간이면 reminderOffsetMinutes 120으로 만든다` — 칩 "마감 알림 직접 입력" → TextInput(accessibilityLabel "알림 시점 숫자") "2" → 단위 칩 "알림 시점 단위 시간" → 저장 → 120.
  - TodoFormScreen: `직접 입력이 비면 오류 문구를 보여 주고 만들지 않는다` — CUSTOM_REMINDER_ERROR 텍스트 노출.
  - TodoFormScreen: `직접 입력 후 프리셋 칩을 고르면 프리셋으로 저장한다`.
  - TodoDetailScreen: `저장된 2880은 직접 입력 2 / 일로 보이고 그대로 저장하면 유지된다`.
  - TodoDetailScreen: `직접 입력이 빈 채 마감을 지우면 오류 없이 null로 저장한다`.

- [ ] **Step 2: 실패 확인** — `cd mobile && npx jest src/screens/__tests__/TodoFormScreen.test.tsx src/screens/__tests__/TodoDetailScreen.test.tsx` → 새 테스트 FAIL.

- [ ] **Step 3: 구현**
  - ReminderField 칩 목록 끝에 `{ value: "custom", label: "직접 입력" }`. `value === "custom" && !disabled`일 때 아래 줄: `TextInput`(`keyboardType="number-pad"`, accessibilityLabel "알림 시점 숫자", 최소 터치 높이 `MIN_TOUCH_TARGET`) + `ReminderChips`(options `REMINDER_UNIT_OPTIONS`, accessibilityPrefix "알림 시점 단위") + "전".
  - 두 화면에 `const [customReminder, setCustomReminder] = useState<CustomReminderInput>(...)` — Detail은 초기값·`todo` 동기화(`:129`)에서 choice가 custom이면 `offsetToCustom`.
  - 저장: `showReminder`일 때만 `resolveReminderChoice(reminderChoice, customReminder)` → `ok:false`면 기존 `setError(error)` 후 return(Form은 `setShowMore(true)` 필요 여부를 알림 칸 위치에 맞춰 판단). 아니면 null.

- [ ] **Step 4: 통과 확인** — `cd mobile && npx jest` 전체 PASS, `TZ=America/New_York npx jest src/screens` PASS, `npx tsc --noEmit` PASS.

- [ ] **Step 5: 커밋** — `feat(mobile): 마감 알림 직접 입력`.

---

## 마무리 (Task 외)

- 시뮬레이터 실측(키패드·칩 줄바꿈)은 1.1.0 시뮬레이터 점검 때 함께 — 사용자 확인 항목으로 PR에 남긴다.
- PR 본문에 "이미 나간 앱 1.0.x에서 저장 시 직접 입력 값이 기본값으로 덮임(감수)" 명시.
