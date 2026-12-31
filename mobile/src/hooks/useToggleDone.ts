import { useCallback, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { planDoneUndo, planTodoUpdate, writeTodoUpdates, type Todo, type TodoWrite } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { reportError } from "../shared/lib/sentry";
import { useToast } from "../shared/ui/toast/ToastProvider";
import { applyTodoWrites, refetchAfterLastSave, revertTodos } from "./todoCacheWrites";
import { UPDATE_TODO_KEY } from "./updateTodoKey";
import { useUpdateTodo } from "./useUpdateTodo";

/** 완료한 행이 사라지면 아래 행이 그 자리로 올라온다. 이어서 눌린 탭이 다음 할 일까지 끝내지 않게 무시하는 시간. */
export const TAP_GUARD_MS = 500;
const MAX_TITLE_LENGTH = 20;

const doneMessage = (title: string) => {
  const chars = Array.from(title);
  const short = chars.length > MAX_TITLE_LENGTH ? `${chars.slice(0, MAX_TITLE_LENGTH).join("")}…` : title;
  return `"${short}" 할 일을 완료했어요`;
};

/** 함께 완료된 상위·하위 안내. 없으면 undefined. */
const describeCascade = (todo: Todo, before: Todo[]): string | undefined => {
  const others = planTodoUpdate(todo.id, { status: "done" }, before, "").filter(
    ({ id, updates }) =>
      id !== todo.id && updates.status === "done" && before.find((t) => t.id === id)?.status !== "done",
  );
  if (others.length === 0) return undefined;
  return todo.parentId ? "상위 할 일도 함께 완료했어요" : `하위 할 일 ${others.length}개도 함께 완료했어요`;
};

/** 한 번 눌러 완료(완료한 할 일은 시작 전으로). 완료하면 "실행 취소"가 있는 안내를 띄운다. */
export const useToggleDone = () => {
  const { user } = useAuthState();
  const uid = user?.uid;
  const queryClient = useQueryClient();
  const toast = useToast();
  const { mutate: updateTodo } = useUpdateTodo();
  const queryKey = ["todos", uid];
  const lastDoneAt = useRef(-Infinity);

  const { mutate: restore } = useMutation({
    mutationKey: UPDATE_TODO_KEY,
    mutationFn: (writes: TodoWrite[]) => writeTodoUpdates(db, writes),
    onMutate: async (writes) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      return applyTodoWrites(queryClient, queryKey, writes);
    },
    onError: (error, _writes, before) => {
      if (before) revertTodos(queryClient, queryKey, before);
      reportError(error);
      toast.show("되돌리지 못했어요", "잠시 후 다시 시도해주세요");
    },
    onSettled: () => refetchAfterLastSave(queryClient, queryKey),
  });

  return useCallback(
    (todo: Todo) => {
      if (Date.now() - lastDoneAt.current < TAP_GUARD_MS) return;
      if (todo.status === "done") {
        updateTodo({ id: todo.id, fields: { status: "todo", doneAt: null }, title: todo.title });
        return;
      }

      lastDoneAt.current = Date.now();
      const readTodos = () => queryClient.getQueryData<Todo[]>(["todos", uid]) ?? [];
      const before = readTodos();
      updateTodo({ id: todo.id, fields: { status: "done", doneAt: new Date().toISOString() }, title: todo.title });
      toast.show(doneMessage(todo.title), describeCascade(todo, before), {
        label: "실행 취소",
        onPress: () => {
          const writes = planDoneUndo(todo.id, before, readTodos());
          if (writes.length > 0) restore(writes);
        },
      });
    },
    [queryClient, restore, toast, uid, updateTodo],
  );
};
