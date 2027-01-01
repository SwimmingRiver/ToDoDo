import { useCallback, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Sentry from "@sentry/react";
import { planDoneUndo, planTodoUpdate, type TodoWrite } from "@tododo/core/dist/api/todoApi.js";
import { useToast } from "@/shared/ui/toast/useToast";
import type { Todo } from "../types";
import { writeTodoStatuses } from "../api";
import { UPDATE_TODO_KEY, UPDATE_TODO_SCOPE, refetchAfterLastSave } from "./updateTodoKey";
import { useUpdateTodo } from "./useUpdateTodo";

/** 완료한 행이 사라지면 아래 행이 그 자리로 올라온다. 이어진 클릭이 다음 할 일까지 끝내지 않게 무시하는 시간. */
export const CLICK_GUARD_MS = 500;
const UNDO_TOAST_DURATION = 6000;
const MAX_TITLE_LENGTH = 20;

const doneMessage = (title: string) => {
  const chars = Array.from(title);
  const short = chars.length > MAX_TITLE_LENGTH ? `${chars.slice(0, MAX_TITLE_LENGTH).join("")}…` : title;
  return `"${short}" 할 일을 완료했어요`;
};

/** 이 할 일을 완료하면 함께 완료되는 상위·하위 개수. */
const countAlsoDone = (todo: Todo, before: Todo[]): number =>
  planTodoUpdate(todo.id, { status: "done" }, before, "").filter(
    ({ id, updates }) =>
      id !== todo.id && updates.status === "done" && before.find((t) => t.id === id)?.status !== "done",
  ).length;

const describeAlsoDone = (todo: Todo, count: number): string | undefined => {
  if (count === 0) return undefined;
  return todo.parentId ? "상위 할 일도 함께 완료했어요" : `하위 할 일 ${count}개도 함께 완료했어요`;
};

interface UseToggleDoneOptions {
  /** 하위를 완료해도 그 행이 제자리에 있는 화면인지(목록의 펼친 카드). 오늘 화면은 완료 묶음으로 옮겨 간다. */
  childRowsStay?: boolean;
}

/**
 * 한 번 눌러 완료(완료한 할 일은 시작 전으로). 완료하면 "실행 취소"가 있는 토스트를 띄운다.
 * 앱 useToggleDone과 같은 동작이고, 되돌릴 내용은 core planDoneUndo가 계산한다.
 */
export const useToggleDone = ({ childRowsStay = false }: UseToggleDoneOptions = {}) => {
  const queryClient = useQueryClient();
  // 토스트가 뜰 때마다 컨텍스트 값이 새로 만들어진다. 함수만 꺼내 써야 행(memo)에 넘기는 참조가 유지된다.
  const { success, error: showError, info, dismiss } = useToast();
  const { mutateAsync: updateTodo } = useUpdateTodo();
  const lastDone = useRef<{ id: string; at: number; rowsMoved: boolean } | null>(null);
  const doneToastId = useRef<string | null>(null);

  const dismissDoneToast = useCallback(() => {
    if (doneToastId.current) dismiss(doneToastId.current);
    doneToastId.current = null;
  }, [dismiss]);

  const { mutate: restore } = useMutation({
    mutationKey: UPDATE_TODO_KEY,
    scope: UPDATE_TODO_SCOPE,
    mutationFn: (writes: TodoWrite[]) => writeTodoStatuses(writes),
    onMutate: async (writes) => {
      await queryClient.cancelQueries({ queryKey: ["todos"] });
      const updatesById = new Map(writes.map((write) => [write.id, write.updates]));
      const before = new Map(
        (queryClient.getQueryData<Todo[]>(["todos"]) ?? [])
          .filter((t) => updatesById.has(t.id))
          .map((t) => [t.id, t]),
      );
      queryClient.setQueryData<Todo[]>(["todos"], (todos) =>
        todos?.map((t) => ({ ...t, ...updatesById.get(t.id) })),
      );
      writes.forEach(({ id, updates }) =>
        queryClient.setQueryData<Todo>(["todoDetail", id], (old) => old && { ...old, ...updates }),
      );
      return before;
    },
    onError: (error, _writes, before) => {
      // 되돌리려던 항목만 원래대로 둔다. 그 사이 바꾼 다른 할 일은 유지한다.
      queryClient.setQueryData<Todo[]>(["todos"], (todos) => todos?.map((t) => before?.get(t.id) ?? t));
      Sentry.captureException(error, { tags: { feature: "doneUndo" } });
      showError("되돌리지 못했어요", "잠시 후 다시 시도해 주세요");
    },
    onSettled: () => refetchAfterLastSave(queryClient),
  });

  const toggleDone = useCallback(
    (row: Todo) => {
      const last = lastDone.current;
      // 행이 옮겨 간 직후이거나 같은 행을 연달아 누른 것만 무시한다. 제자리에 있는 하위는 빠르게 이어서 체크할 수 있다.
      if (last && Date.now() - last.at < CLICK_GUARD_MS && (last.rowsMoved || last.id === row.id)) return;

      const readTodos = () => queryClient.getQueryData<Todo[]>(["todos"]) ?? [];
      const before = readTodos();
      const todo = before.find((t) => t.id === row.id) ?? row;
      // mutate의 콜백은 화면을 떠나면 불리지 않는다. 실패를 놓치지 않게 프로미스로 받는다.
      const save = (updated: Todo, onFail?: () => void) =>
        void updateTodo(updated).catch(() => {
          onFail?.();
          showError("변경 실패", "상태 변경 중 오류가 생겼어요");
        });

      if (todo.status === "done") {
        // 방금 완료한 것을 직접 풀었으면 "완료했어요 · 실행 취소"가 더는 맞지 않는다.
        if (last?.id === todo.id) dismissDoneToast();
        save({ ...todo, status: "todo", doneAt: null });
        return;
      }

      const alsoDone = countAlsoDone(todo, before);
      // 하위가 제자리에 있는 화면이라도, 상위까지 완료되면 목록에서 카드가 통째로 사라진다.
      const rowsMoved = !childRowsStay || !todo.parentId || alsoDone > 0;
      lastDone.current = { id: todo.id, at: Date.now(), rowsMoved };

      // 토스트가 퇴장하는 동안 버튼이 남아 두 번 눌릴 수 있어 한 번만 실행한다.
      let undone = false;
      dismissDoneToast();
      const toastId = success(doneMessage(todo.title), describeAlsoDone(todo, alsoDone), {
        duration: UNDO_TOAST_DURATION,
        action: {
          label: "실행 취소",
          onClick: () => {
            if (undone) return;
            undone = true;
            const writes = planDoneUndo(todo.id, before, readTodos());
            if (writes.length > 0) restore(writes);
            else info("그 사이 바뀐 할 일이라 되돌리지 않았어요");
          },
        },
      });
      doneToastId.current = toastId;

      // 완료가 저장되지 않았으면 "완료했어요"를 남겨 두지 않는다.
      save({ ...todo, status: "done", doneAt: new Date().toISOString() }, () => dismiss(toastId));
    },
    [childRowsStay, dismiss, dismissDoneToast, info, queryClient, restore, showError, success, updateTodo],
  );

  return { toggleDone, dismissDoneToast };
};
