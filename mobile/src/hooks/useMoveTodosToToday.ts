import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { doc, writeBatch } from "firebase/firestore";
import type { Todo } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { reportError } from "../shared/lib/sentry";
import { planMoveToToday, type MoveToTodayPatch } from "../shared/utils/moveToToday";

/** 실행 취소를 누를 수 있는 시간(웹 토스트와 같은 6초). */
export const NOTICE_DURATION_MS = 6000;
const BATCH_LIMIT = 500;

type DateUpdate = Pick<MoveToTodayPatch, "id" | "dueAt" | "startAt">;

// updatedAt은 캘린더 동기화가 변경을 알아채는 기준이라 항상 함께 쓴다.
const writeDates = async (updates: DateUpdate[]): Promise<void> => {
  const updatedAt = new Date().toISOString();
  for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    updates.slice(i, i + BATCH_LIMIT).forEach(({ id, dueAt, startAt }) => {
      batch.update(doc(db, "todos", id), { dueAt, startAt, updatedAt });
    });
    await batch.commit();
  }
};

export interface MoveNotice {
  message: string;
  isError: boolean;
  onUndo?: () => void;
}

/**
 * 놓친 일을 오늘로 옮기고, 잠깐 보이는 안내(notice)에서 되돌리게 한다. 웹 useMoveTodosToToday 대응.
 * 마지막 항목을 옮기면 "놓친 일" 섹션이 사라지므로, 안내가 남도록 섹션이 아니라 화면에서 부른다.
 * 알림 재예약은 useReminderRefresh가 todos 변화를 보고 처리하므로 여기서 신호를 보내지 않는다.
 */
export const useMoveTodosToToday = () => {
  const { user } = useAuthState();
  const uid = user?.uid;
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);
  const [notice, setNotice] = useState<MoveNotice | null>(null);
  // isPending은 다음 렌더에서야 바뀌므로, 같은 틱의 연타를 막으려면 ref가 먼저 필요하다.
  const pendingRef = useRef(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // 쓰고 나서 새 데이터가 캐시에 들어올 때까지 가드를 유지한다(낡은 목록으로 다시 옮기지 않게).
  // 실패해도 일부 묶음만 쓰였을 수 있어 실제 상태를 다시 가져온다.
  const write = useCallback(
    async (updates: DateUpdate[]): Promise<boolean> => {
      pendingRef.current = true;
      setIsPending(true);
      let written = false;
      try {
        try {
          await writeDates(updates);
          written = true;
        } catch (error) {
          reportError(error);
        }
        await queryClient.invalidateQueries({ queryKey: ["todos", uid] });
      } finally {
        pendingRef.current = false;
        setIsPending(false);
      }
      return written;
    },
    [queryClient, uid],
  );

  const undo = useCallback(
    async (patches: MoveToTodayPatch[]) => {
      if (pendingRef.current) return;
      setNotice(null);

      const current = queryClient.getQueryData<Todo[]>(["todos", uid]);
      const byId = new Map((current ?? []).map((todo) => [todo.id, todo]));
      // 그 사이 끝냈거나 지웠거나 날짜를 직접 고친 항목은 그 변경을 덮어쓰지 않는다.
      const restore = patches
        .filter((patch) => {
          if (!current) return true;
          const todo = byId.get(patch.id);
          return (
            !!todo && todo.status !== "done" && todo.dueAt === patch.dueAt && todo.startAt === patch.startAt
          );
        })
        .map(({ id, prev }) => ({ id, ...prev }));
      if (restore.length === 0) return;

      if (!(await write(restore))) {
        setNotice({ message: "되돌리지 못했어요. 잠시 후 다시 시도해 주세요", isError: true });
      }
    },
    [queryClient, uid, write],
  );

  const move = useCallback(
    async (todos: Todo[]) => {
      if (pendingRef.current) return;
      const patches = planMoveToToday(todos);
      if (patches.length === 0) return;

      setNotice(null);
      const written = await write(patches.map(({ id, dueAt, startAt }) => ({ id, dueAt, startAt })));
      setNotice(
        written
          ? { message: `${patches.length}개를 오늘로 옮겼어요`, isError: false, onUndo: () => void undo(patches) }
          : { message: "옮기지 못했어요. 잠시 후 다시 시도해 주세요", isError: true },
      );
    },
    [undo, write],
  );

  return { move, isPending, notice };
};
