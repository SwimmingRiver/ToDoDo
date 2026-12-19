import type { QuickInputResult } from "@tododo/core/dist/quickInput/index.js";
import { toRecurrenceRule } from "@/features/todo/components/recurrence/recurrenceTransform";
import type { Todo } from "@/features/todo/types";
import { parseLocalDateOnly, toDateKey } from "@/shared/utils/date";

// 입력창 maxLength, 체험 입력칸과 같은 제목 길이 제한
const MAX_TITLE_LENGTH = 100;

export type QuickAddRequest =
  | { kind: "single"; todo: Todo; landingDateKey: string }
  | { kind: "recurring"; todo: Todo; landingDateKey: string };

/**
 * 빠른 입력 파싱 결과를 저장용 요청으로 바꾼다.
 * - 아무것도 인식되지 않으면 기존 빠른 추가와 같다: 시작일=선택한 날 로컬 00:00, 마감 없음.
 * - 반복이면 시작일은 인식된 시각, 없으면 선택한 날 00:00. 날짜 인식은 종료일(recurrence.endDate)로 쓰인다.
 * - 시각은 Date#toISOString()으로 UTC 변환한다(split("T")로 날짜를 뽑지 않는다).
 * landingDateKey는 저장된 항목이 목록에 보이게 될 로컬 날짜다.
 */
export const toQuickAddRequest = (result: QuickInputResult, dateKey: string): QuickAddRequest => {
  const base = parseLocalDateOnly(dateKey);
  const recurring = result.recurrence !== null;

  const startDate = result.startAt ?? (result.dueAt === null || recurring ? base : null);
  const dueDate = recurring ? null : result.dueAt;

  const todo = {
    title: result.title.trim().slice(0, MAX_TITLE_LENGTH),
    description: "",
    priority: "medium",
    startAt: startDate ? startDate.toISOString() : null,
    dueAt: dueDate ? dueDate.toISOString() : null,
    ...(recurring ? { recurrence: toRecurrenceRule(result.recurrence) } : {}),
  } as Todo;

  const landing = recurring ? startDate : (startDate ?? dueDate);
  const landingDateKey = toDateKey(landing ?? base);

  return { kind: recurring ? "recurring" : "single", todo, landingDateKey };
};
