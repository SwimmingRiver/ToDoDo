# 도도 알림 말투 개정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 마감 알림 본문을 도도 성격 v2 말투로 바꾼다 — 상황 문구 교체 + 시점 문구를 시점별 도도 말투 후보로.

**Architecture:** `packages/core/src/reminders/message.ts`의 `buildReminderMessage`가 `상황 문구 + " " + 시점 문구`를 만든다. 시점 문구를 `reminderBody` 고정 문장에서 새 표 `REMINDER_TIMING_LINES`의 후보 선택으로 바꾸고, 상황 문구 표를 교체하고, 예외 표 `EXCLUDED_LINES_BY_OFFSET`를 삭제한다. reminder-proxy는 core dist를 쓰므로 코드는 그대로, 테스트 기대값만 바뀐다.

**Tech Stack:** TypeScript, Vitest, npm workspaces(file: 의존성으로 core dist 소비)

**Spec:** `docs/superpowers/specs/2026-12-14-dodo-reminder-voice-design.md`

## Global Constraints

- 문구는 스펙 "확정 문구" 표의 문자열을 **글자 하나 바꾸지 않고** 쓴다(마침표·느낌표·띄어쓰기 포함).
- `reminderBody`와 그 테스트(`reminders.test.ts`)는 바꾸지 않는다 — 웹·앱 알림 기록이 쓴다.
- `buildReminderMessage({ situation, days, offset, seed })` 시그니처는 유지한다(reminder-proxy가 그대로 호출).
- 상황이 `none`이면 시점 문구만. 상황 후보가 비면 시점 문구만(안전장치 유지).
- 같은 seed면 항상 같은 본문(재시도 결정론).
- firebase import 금지(core 규칙).

## Review Focus

- 상황 문구와 시점 문구가 같이 움직여 일부 조합이 영영 안 나온다 → 시점 선택 seed는 `${seed}:timing`으로 구분하고, FNV-1a 최하위 비트 상관을 끊도록 `hash`에 마무리 섞기를 더한다. 상황 문구가 같은 본문들 안에서도 시점 후보가 둘 다 나오는지 테스트(Task 1).
- `{days}`가 null이면 "일 동안"처럼 숫자가 빠진다 → 기존 동작(`days ?? ""`) 유지, 분류기가 inProgressLong을 days≥7일 때만 주므로 도달 불가. 새 테스트 불필요.
- 문구가 길어져 잠금화면에서 잘린다 → 모든 상황×시점×후보 조합이 60자 이하인지 테스트(Task 1). 스펙 목표는 50자 안팎, 상한은 여유를 둔 값(Claude 판단).
- 시점 문구 표에 오프셋 하나가 빠져 undefined가 붙는다 → `Record<ReminderOffsetMinutes, …>` 타입으로 컴파일 시 막고, 모든 오프셋 조합에 "undefined" 미포함 테스트(기존 테스트 유지).
- reminder-proxy가 낡은 core dist로 테스트되어 통과한다 → Task 2에서 core 빌드 후 proxy 테스트.

---

### Task 1: core 문구 교체와 시점 문구 표

**Files:**
- Modify: `packages/core/src/reminders/message.ts`
- Test: `packages/core/src/reminders/__tests__/message.test.ts`

**Interfaces:**
- Produces:
  - `export const REMINDER_TIMING_LINES: Record<ReminderOffsetMinutes, readonly string[]>`
  - `REMINDER_SITUATION_LINES`(같은 이름·타입, 값만 교체)
  - `buildReminderMessage` 시그니처 불변. 본문 = `[상황 문구(있으면)] + 시점 문구`.
  - `index.ts`는 이미 `export * from "./message"`라 추가 export 작업 없음.

- [ ] **Step 1: 테스트 갱신 (실패하는 테스트 먼저)**

`message.test.ts`의 `describe("buildReminderMessage")`를 아래 기준으로 바꾼다. import에 `REMINDER_TIMING_LINES` 추가.

삭제할 테스트(예외 표 삭제로 의미 없어짐):
- "정각 알림의 시작 전 문구는 \"이거 잊으신 건 아니죠?\"만 쓴다"
- "하루 전 알림에는 \"오늘 끝내 봐요!\" 문구를 쓰지 않는다"
- "다른 시점에서는 빠진 후보도 여전히 쓴다"

바꿀/추가할 테스트:

```ts
it("확정 문구 그대로다", () => {
  expect(REMINDER_TIMING_LINES).toEqual({
    1440: ["마감은 내일 이 시간이에요. 아직 여유 있어요.", "내일 이 시간이 마감이에요. 오늘 조금만 해 둘까요?"],
    60: ["1시간 남았어요. 지금 시작하면 넉넉해요.", "마감까지 1시간이에요. 딱 좋은 때예요."],
    30: ["30분 남았어요! 저도 떨려요. 같이 끝내요.", "마감까지 30분이에요. 같이 끝내요."],
    10: ["10분 남았어요! 도도 날개가 떨려요.", "마감 10분 전이에요! 마지막 체크 가요."],
    0: ["지금 마감이에요! 저도 떨려요.", "마감 시간이에요. 못 끝냈으면 옮기는 것도 결정이에요."],
  });
  expect(REMINDER_SITUATION_LINES).toEqual({
    almostDone: ["거의 다 했어요!", "마지막 한 걸음만 남았어요!", "체크 직전이에요!"],
    inProgress: ["하는 중인 거 알지만 알려 드려요.", "잘하고 있어요. 혹시 몰라서요."],
    inProgressLong: ["{days}일 동안 함께한 일이에요.", "{days}일째 같이 붙잡고 있는 일이에요."],
    notStarted: ["아직 시작 전이라 알려 드려요.", "도도가 살짝 알려 드려요."],
  });
});

it("none이면 시점 문구만", () => {
  const body = buildReminderMessage({ situation: "none", days: null, offset: 30, seed: "t1:1" });
  expect(REMINDER_TIMING_LINES[30]).toContain(body);
});

it("상황 문구 뒤에 시점 문구를 붙인다", () => {
  const body = buildReminderMessage({ situation: "almostDone", days: null, offset: 30, seed: "t1:1" });
  const combos = REMINDER_SITUATION_LINES.almostDone.flatMap((s) => REMINDER_TIMING_LINES[30].map((t) => `${s} ${t}`));
  expect(combos).toContain(body);
});

it("시점 문구는 상황 문구와 따로 골라 두 후보가 모두 나온다", () => {
  for (const offset of REMINDER_OFFSETS) {
    const timings = new Set(
      Array.from({ length: 30 }, (_, i) =>
        buildReminderMessage({ situation: "none", days: null, offset, seed: `t${i}:1` }),
      ),
    );
    expect(timings.size).toBe(2);
  }
  // 상황 문구가 같은 본문들 안에서도 시점 후보가 둘 다 나온다(같은 seed로 고르면 묶여 버린다)
  const bodies = Array.from({ length: 60 }, (_, i) =>
    buildReminderMessage({ situation: "inProgress", days: null, offset: 30, seed: `t${i}:1` }),
  );
  const first = REMINDER_SITUATION_LINES.inProgress[0];
  const withFirst = new Set(bodies.filter((b) => b.startsWith(first)));
  expect(withFirst.size).toBe(2);
});

it("모든 조합이 60자 이하다", () => {
  for (const lines of Object.values(REMINDER_SITUATION_LINES)) {
    for (const offset of REMINDER_OFFSETS) {
      for (const s of lines) {
        for (const t of REMINDER_TIMING_LINES[offset]) {
          expect(`${s.replace("{days}", "100")} ${t}`.length).toBeLessThanOrEqual(60);
        }
      }
    }
  }
});
```

"모든 상황·시점 조합에서 문구가 비지 않는다"는 유지하되, 비교 기준을 `reminderBody(offset).length + 1` 대신 `Math.min(...REMINDER_TIMING_LINES[offset].map((l) => l.length)) + 1`로 바꾼다. "{days}를 기간으로 바꾼다", "같은 seed면 같은 문구…"는 그대로 둔다. `reminderBody` import가 안 쓰이게 되면 지운다.

- [ ] **Step 2: 실패 확인**

Run: `cd packages/core && npx vitest run src/reminders/__tests__/message.test.ts`
Expected: FAIL — `REMINDER_TIMING_LINES` export 없음 / 문구 불일치

- [ ] **Step 3: `message.ts` 구현**

- `REMINDER_SITUATION_LINES` 값을 스펙 표로 교체(키 순서는 기존 유지 가능, `toEqual`은 순서 무관).
- `REMINDER_TIMING_LINES: Record<ReminderOffsetMinutes, readonly string[]>`를 스펙 표 그대로 추가.
- `EXCLUDED_LINES_BY_OFFSET`와 그 사용처 삭제.
- `hash`에 마무리 섞기(murmur3 fmix32)를 더한다. **이유:** FNV-1a는 곱하는 소수가 홀수라 최하위 비트가 "글자들 최하위 비트의 XOR"로만 정해진다. 그래서 `seed`와 `${seed}:timing`의 `% 2` 결과가 항상 같거나 항상 반대가 되어, 후보가 2개인 상황 문구와 시점 문구가 묶여 버린다(조합 절반이 영영 안 나옴). 반환 직전에:

  ```ts
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
  ```
  기존 알림의 문구 선택이 바뀌지만, 문구 자체가 전부 바뀌는 개정이라 문제없다.
- `buildReminderMessage`: 시점 문구 = `pickReminderLine(REMINDER_TIMING_LINES[offset], `${seed}:timing`) ?? reminderBody(offset)`. 상황이 `none`이거나 상황 후보 선택이 null이면 시점 문구만 반환, 아니면 `${상황 문구(days 치환)} ${시점 문구}`.
- 파일 머리 주석과 `taskDays` 주석의 "N일 동안 시간이 있었는데" 문구 언급을 새 문구 기준으로 고친다("2026-12-14 개정, 스펙 경로").

- [ ] **Step 4: 통과 확인**

Run: `cd packages/core && npx vitest run src/reminders && npx tsc -p tsconfig.json --noEmit`
Expected: PASS, 타입 오류 0

- [ ] **Step 5: 커밋**

```bash
git add packages/core/src/reminders/message.ts packages/core/src/reminders/__tests__/message.test.ts
git commit -m "feat(core): 도도 알림 말투 개정 — 시점별 문구와 상황 문구 교체"
```

---

### Task 2: reminder-proxy 테스트 기대값 갱신

**Files:**
- Modify: `reminder-proxy/src/__tests__/alarmRunner.test.ts:7,127-129`

**Interfaces:**
- Consumes: Task 1의 `REMINDER_SITUATION_LINES`, `REMINDER_TIMING_LINES` (`@tododo/core/dist/reminders/index.js`에서)

- [ ] **Step 1: core 빌드 후 실패 확인**

Run: `cd packages/core && npm run build && cd ../../reminder-proxy && npx vitest run src/__tests__/alarmRunner.test.ts`
Expected: FAIL — "도도 상황 문구" 블록의 `startsWithOneOf`가 `... 30분 후 마감이에요`를 기대함

- [ ] **Step 2: 헬퍼 수정**

import에 `REMINDER_TIMING_LINES` 추가. `startsWithOneOf`(이름은 `isComposedOf` 등으로 바꿔도 됨)를 "상황 후보 하나(`{days}`→`10`) + `" "` + `REMINDER_TIMING_LINES[30]` 후보 하나"와 정확히 같은지로 바꾼다. 이 블록의 테스트 본문은 그대로.

- [ ] **Step 3: 통과 확인**

Run: `cd reminder-proxy && npx vitest run && npx tsc --noEmit`
Expected: PASS, 타입 오류 0 (`fcm.test.ts`의 "30분 후 마감이에요"는 FCM 페이로드 고정 입력이라 바꾸지 않는다)

- [ ] **Step 4: 전체 확인**

Run: `cd packages/core && npx vitest run && TZ=America/New_York npx vitest run src/reminders`
Expected: PASS (ms 차이 계산이라 TZ 무관하지만 프로젝트 규칙대로 확인)

- [ ] **Step 5: 커밋**

```bash
git add reminder-proxy/src/__tests__/alarmRunner.test.ts
git commit -m "test(reminder-proxy): 도도 알림 말투 개정 기대값 반영"
```
