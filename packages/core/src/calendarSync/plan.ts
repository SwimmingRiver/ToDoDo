import type { Todo } from "../types/todo.js";
import { toDateKeyFromISO } from "../insights/date.js";
import { resolveReminderOffset } from "../reminders/index.js";
import type { SyncSnapshot, SyncTodoPayload, SyncTodoResult } from "./types.js";

/** 구글 종일 일정의 날짜가 될 시각. 마감이 우선이고, 없으면 시작일이다(캘린더 화면에서 날짜를 골라
 *  추가한 할 일은 시작일만 있다). 둘 다 없으면 놓을 날짜가 없어 보내지 않는다. */
const syncDateOf = (todo: Todo): string | null => todo.dueAt || todo.startAt || null;

/** ToDoDo 캘린더에 보이는 할 일(시작일이나 마감일이 있음)과 같은 기준이다. */
export const isSyncEligible = (todo: Todo): boolean => !!syncDateOf(todo) && !todo.archived;

/**
 * 구글 기본 알림을 남길지. 알림은 ToDoDo가 보내므로, ToDoDo가 이 할 일 알림을 보내지 않을
 * 때(할 일 또는 사용자 기본값이 "off")만 남긴다 — 일정마다 알림이 정확히 하나가 되게.
 * 완료한 할 일은 ToDoDo도 안 보내지만 완료한 일로 울릴 이유가 없어 구글 알림도 끈다.
 * 마감이 없는 할 일은 ToDoDo에서 알림을 걸 수도 끌 수도 없으므로 구글 알림도 끈다 — 남기면
 * 사용자가 설정한 적 없는 알림이 울린다.
 * 알림 권한 거부는 여기서 알 수 없다(연동 안내 문구로 대응).
 */
export const shouldKeepGoogleReminders = (todo: Todo, reminderDefault?: unknown): boolean =>
  todo.status !== "done" &&
  !!todo.dueAt &&
  resolveReminderOffset(todo.reminderOffsetMinutes, reminderDefault) === null;

export interface CalendarSyncPlan {
  upserts: SyncTodoPayload[];
  deletes: SyncTodoPayload[];
  eligibleById: Map<string, Todo>;
}

/** reminderDefault: 사용자 알림 기본값(userSettings). 없으면 core 기본값으로 판단한다. */
export const planCalendarSync = (
  todos: Todo[],
  snapshot: SyncSnapshot,
  reminderDefault?: unknown,
): CalendarSyncPlan => {
  const eligible = todos.filter(isSyncEligible);
  const eligibleById = new Map(eligible.map((t) => [t.id, t]));

  // Firestore에 googleEventId가 없으면 스냅샷이 뭐라 하든 미동기화 상태다 —
  // 다른 기기에서 연동을 해제했거나 저장소가 어긋난 경우에도 앱 진입 시 스스로
  // 복구되게 한다.
  const keepById = new Map(eligible.map((t) => [t.id, shouldKeepGoogleReminders(t, reminderDefault)]));
  const upserts: SyncTodoPayload[] = eligible
    .filter((t) => {
      if (!t.googleEventId) return true;
      const entry = snapshot.get(t.id);
      if (entry?.updatedAt !== t.updatedAt) return true;
      // 알림 기본값만 바뀐 경우. 기록이 없는 옛 항목은 비교하지 않는다.
      return entry.keepGoogleReminders !== undefined && entry.keepGoogleReminders !== keepById.get(t.id);
    })
    .map((t) => ({
      id: t.id,
      title: t.title,
      // Worker는 UTC로만 동작해 로컬 캘린더 날짜를 모른다 — 반드시 로컬
      // 타임존 기준으로 변환해서 보낸다 (ISO 문자열을 그대로 슬라이싱 금지).
      // 필드 이름은 dueAt이지만 마감이 없으면 시작일이 들어간다(Worker 계약 유지).
      dueAt: toDateKeyFromISO(syncDateOf(t) as string),
      // Firestore의 id만 믿고 스냅샷 id로는 폴백하지 않는다 — 연동 해제로 지워진
      // 이벤트는 404가 아니라 tombstone(구글이 status:"cancelled"로 돌려줌)이라,
      // 스냅샷의 옛 id로 PATCH하면 성공처럼 보이면서 캘린더엔 영영 안 나타난다.
      // null이면 Worker가 결정론적 id로 POST→409→status:"confirmed"로 되살리기
      // 경로를 타 같은 이벤트로 수렴한다.
      googleEventId: t.googleEventId ?? null,
      action: "upsert" as const,
      keepGoogleReminders: keepById.get(t.id) ?? false,
    }));

  const deletes: SyncTodoPayload[] = Array.from(snapshot.entries())
    .filter(([id, entry]) => !eligibleById.has(id) && !!entry.googleEventId)
    .map(([id, entry]) => ({
      id,
      title: "",
      dueAt: "",
      googleEventId: entry.googleEventId,
      action: "delete" as const,
    }));

  return { upserts, deletes, eligibleById };
};

export interface FirestoreGoogleEventIdUpdate {
  todoId: string;
  googleEventId: string | null;
}

/** 동기화 결과를 스냅샷(제자리 갱신)과 Firestore 업데이트 목록에 반영한다. */
export const applySyncResults = (
  results: SyncTodoResult[],
  eligibleById: Map<string, Todo>,
  existingTodoIds: Set<string>,
  snapshot: SyncSnapshot,
  /** 이번에 보낸 payload. 주면 keepGoogleReminders를 스냅샷에 기록한다. */
  sent?: SyncTodoPayload[],
): { firestoreUpdates: FirestoreGoogleEventIdUpdate[] } => {
  const firestoreUpdates: FirestoreGoogleEventIdUpdate[] = [];
  const sentKeepById = new Map(
    (sent ?? []).flatMap((p) => (p.keepGoogleReminders === undefined ? [] : [[p.id, p.keepGoogleReminders] as const])),
  );

  for (const { id, googleEventId, error } of results) {
    if (error) {
      // 스냅샷을 갱신하지 않는다 — 다음 실행에서 updatedAt이 그대로 다르게 남아
      // 이 항목이 다시 동기화 대상에 잡힌다.
      continue;
    }
    const todo = eligibleById.get(id);
    if (todo) {
      const keepGoogleReminders = sentKeepById.get(id);
      snapshot.set(
        id,
        keepGoogleReminders === undefined
          ? { updatedAt: todo.updatedAt, googleEventId }
          : { updatedAt: todo.updatedAt, googleEventId, keepGoogleReminders },
      );
      if (todo.googleEventId !== googleEventId) firestoreUpdates.push({ todoId: id, googleEventId });
    } else {
      // 삭제 성공. 스냅샷에서는 지우되, Todo 문서 자체가 아직 존재한다면
      // (archived·날짜 제거로 대상에서만 빠진 경우) googleEventId도 같이 지운다 —
      // 안 지우면 나중에 다시 대상이 됐을 때 이미 삭제된 이벤트 id로 PATCH를
      // 시도해 계속 실패한다.
      snapshot.delete(id);
      if (existingTodoIds.has(id)) firestoreUpdates.push({ todoId: id, googleEventId: null });
    }
  }

  return { firestoreUpdates };
};
