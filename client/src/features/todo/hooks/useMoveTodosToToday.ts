import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import * as Sentry from "@sentry/react";
import { useToast } from "@/shared/ui/toast/useToast";
import type { Todo } from "../types";
import { writeTodoDates } from "../api";
import { planMoveToToday } from "../utils/moveToToday";
import { waitForSaves } from "./updateTodoKey";

const UNDO_TOAST_DURATION = 6000;

// 놓친 일을 오늘로 옮기고, 토스트의 "실행 취소"로 원래 값으로 되돌린다.
// 알림 재예약은 useReminderRefresh가 todos 변화를 보고 처리하므로 여기서 신호를 보내지 않는다.
export const useMoveTodosToToday = () => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);

  // 낡은 캐시로 같은 항목을 다시 옮기지 않도록, 호출하는 쪽이 새로 받아오기가 끝날 때까지 기다린다.
  const invalidate = useCallback(async (): Promise<void> => {
    // 아직 저장 중인 완료가 있으면 옛 상태를 읽어 와 체크가 풀려 보인다.
    await waitForSaves(queryClient);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["todos"] }),
      queryClient.invalidateQueries({ queryKey: ["todoDetail"] }),
    ]);
  }, [queryClient]);

  const move = useCallback(
    async (todos: Todo[]): Promise<void> => {
      if (pendingRef.current) return;

      const { patches } = planMoveToToday(todos);
      if (patches.length === 0) return;

      pendingRef.current = true;
      setIsPending(true);
      let written = false;
      try {
        try {
          await writeTodoDates(
            patches.map(({ id, dueAt, startAt }) => ({ id, dueAt, startAt })),
          );
          written = true;
        } catch (error) {
          // 일부 청크만 쓰였을 수 있어 실패해도 실제 상태를 다시 가져온다.
          Sentry.captureException(error, { tags: { feature: "moveToToday" } });
        }
        // 성공·실패 모두 새 데이터가 캐시에 반영된 뒤에야 가드를 푼다.
        await invalidate();
      } finally {
        pendingRef.current = false;
        setIsPending(false);
      }

      if (!written) {
        toast.error("옮기지 못했어요", "잠시 후 다시 시도해 주세요");
        return;
      }

      // 토스트가 퇴장하는 동안 버튼이 남아 두 번 눌릴 수 있어 한 번만 실행한다.
      let undone = false;
      const undo = async () => {
        if (undone) return;
        undone = true;

        const current = queryClient.getQueryData<Todo[]>(["todos"]);
        const doneIds = new Set(
          (current ?? []).filter((t) => t.status === "done").map((t) => t.id),
        );
        // 그 사이 삭제된 문서가 있으면 batch.update가 청크 전체를 실패시키므로
        // 캐시가 있을 때는 캐시에 남은 항목만 되쓴다(캐시가 없으면 전부 시도).
        const existingIds = current ? new Set(current.map((t) => t.id)) : null;
        // 옮긴 뒤 날짜를 직접 고친 항목은 그 수정을 덮어쓰지 않도록 되돌리지 않는다.
        const currentById = new Map((current ?? []).map((t) => [t.id, t]));
        const editedAfterMove = (p: (typeof patches)[number]) => {
          const t = currentById.get(p.id);
          return !!t && (t.dueAt !== p.dueAt || t.startAt !== p.startAt);
        };
        const restore = patches
          .filter(
            (p) =>
              !doneIds.has(p.id) &&
              (!existingIds || existingIds.has(p.id)) &&
              !editedAfterMove(p),
          )
          .map((p) => ({ id: p.id, dueAt: p.prev.dueAt, startAt: p.prev.startAt }));
        if (restore.length === 0) return;

        try {
          await writeTodoDates(restore);
        } catch (error) {
          Sentry.captureException(error, { tags: { feature: "moveToToday" } });
          toast.error("되돌리지 못했어요", "잠시 후 다시 시도해 주세요");
        } finally {
          await invalidate();
        }
      };

      toast.success(`${patches.length}개를 오늘로 옮겼어요`, undefined, {
        duration: UNDO_TOAST_DURATION,
        action: { label: "실행 취소", onClick: undo },
      });
    },
    [invalidate, queryClient, toast],
  );

  return { move, isPending };
};
