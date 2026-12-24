import type { QuickInputResult } from "@tododo/core/dist/quickInput/index.js";
import { toRecurrenceRule } from "@/features/todo/components/recurrence/recurrenceTransform";
import type { Todo } from "@/features/todo/types";
import { generateRecurringDueDates, getDefaultHorizonEnd } from "@/features/todo/utils/recurrence";
import { parseLocalDateOnly, toDateKey, toDateKeyFromISO } from "@/shared/utils/date";

// 입력창 maxLength, 체험 입력칸과 같은 제목 길이 제한
export const MAX_TITLE_LENGTH = 100;

export type QuickAddRequest =
  | { kind: "single"; todo: Todo; landingDateKey: string }
  // hasOccurrence: 저장 시 생성 기간(4주) 안에 회차가 하나라도 생기는지. false면 저장이 실패한다.
  // hasTime: 반복할 시각이 적혔는지. 없으면 회차마다 00:00 마감이 되어 전날 밤 알림이 가므로 화면이 막는다.
  | { kind: "recurring"; todo: Todo; landingDateKey: string; hasOccurrence: boolean; hasTime: boolean };

/**
 * 빠른 입력 파싱 결과를 저장용 요청으로 바꾼다.
 * - 아무것도 인식되지 않으면 기존 빠른 추가와 같다: 시작일=선택한 날 로컬 00:00, 마감 없음.
 * - 반복이면 시작일은 인식된 시각, 없으면 선택한 날 00:00. 날짜 인식은 종료일(recurrence.endDate)로 쓰인다.
 * - 마감에 시각이 없으면(00:00) 알림을 끈다. 기본 알림(30분 전)이 전날 23:30에 울리기 때문이다.
 * - 시각은 Date#toISOString()으로 UTC 변환한다(split("T")로 날짜를 뽑지 않는다).
 * landingDateKey는 저장된 항목이 목록에 보이게 될 로컬 날짜다.
 * 반복이면 저장과 같은 규칙으로 계산한 첫 회차 날짜(회차가 없으면 시작일)다.
 */
export const toQuickAddRequest = (result: QuickInputResult, dateKey: string): QuickAddRequest => {
  const base = parseLocalDateOnly(dateKey);
  const recurring = result.recurrence !== null;
  const hasTime = result.tokens.some((token) => token.kind === "time");

  const startDate = result.startAt ?? (result.dueAt === null || recurring ? base : null);
  const dueDate = recurring ? null : result.dueAt;

  const todo = {
    title: result.title.trim().slice(0, MAX_TITLE_LENGTH),
    description: "",
    priority: "medium",
    startAt: startDate ? startDate.toISOString() : null,
    dueAt: dueDate ? dueDate.toISOString() : null,
    ...(recurring ? { recurrence: toRecurrenceRule(result.recurrence) } : {}),
    ...(dueDate && !hasTime ? { reminderOffsetMinutes: "off" } : {}),
  } as Todo;

  if (recurring && todo.recurrence) {
    // 반복 저장(createRecurringTodo)과 같은 생성기·기간으로 회차를 미리 계산한다.
    // 반복이면 startDate는 항상 있다(인식된 시각 또는 선택한 날).
    const start = startDate ?? base;
    const [first] = generateRecurringDueDates(start.toISOString(), todo.recurrence, getDefaultHorizonEnd());
    return {
      kind: "recurring",
      todo,
      landingDateKey: first ? toDateKeyFromISO(first) : toDateKey(start),
      hasOccurrence: first !== undefined,
      hasTime,
    };
  }

  return { kind: "single", todo, landingDateKey: toDateKey(startDate ?? dueDate ?? base) };
};
