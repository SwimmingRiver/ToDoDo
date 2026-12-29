import type { Todo } from "../types/todo.js";
import type { SyncSnapshot, SyncTodoPayload, SyncTodoResult } from "./types.js";
/** ToDoDo 캘린더에 보이는 할 일(시작일이나 마감일이 있음)과 같은 기준이다. */
export declare const isSyncEligible: (todo: Todo) => boolean;
/**
 * 구글 기본 알림을 남길지. 알림은 ToDoDo가 보내므로, ToDoDo가 이 할 일 알림을 보내지 않을
 * 때(할 일 또는 사용자 기본값이 "off")만 남긴다 — 일정마다 알림이 정확히 하나가 되게.
 * 완료한 할 일은 ToDoDo도 안 보내지만 완료한 일로 울릴 이유가 없어 구글 알림도 끈다.
 * 마감이 없는 할 일은 ToDoDo에서 알림을 걸 수도 끌 수도 없으므로 구글 알림도 끈다 — 남기면
 * 사용자가 설정한 적 없는 알림이 울린다.
 * 알림 권한 거부는 여기서 알 수 없다(연동 안내 문구로 대응).
 */
export declare const shouldKeepGoogleReminders: (todo: Todo, reminderDefault?: unknown) => boolean;
export interface CalendarSyncPlan {
    upserts: SyncTodoPayload[];
    deletes: SyncTodoPayload[];
    eligibleById: Map<string, Todo>;
}
/** reminderDefault: 사용자 알림 기본값(userSettings). 없으면 core 기본값으로 판단한다. */
export declare const planCalendarSync: (todos: Todo[], snapshot: SyncSnapshot, reminderDefault?: unknown) => CalendarSyncPlan;
export interface FirestoreGoogleEventIdUpdate {
    todoId: string;
    googleEventId: string | null;
}
/** 동기화 결과를 스냅샷(제자리 갱신)과 Firestore 업데이트 목록에 반영한다. */
export declare const applySyncResults: (results: SyncTodoResult[], eligibleById: Map<string, Todo>, existingTodoIds: Set<string>, snapshot: SyncSnapshot, 
/** 이번에 보낸 payload. 주면 keepGoogleReminders를 스냅샷에 기록한다. */
sent?: SyncTodoPayload[]) => {
    firestoreUpdates: FirestoreGoogleEventIdUpdate[];
};
