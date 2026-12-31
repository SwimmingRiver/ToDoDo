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
  /** 하위를 완료해도 그 행이 제자리에 있는 화면인지(목록의 펼친 카드·상세). 오늘 화면은 완료 묶음으로 옮겨 간다. */
  childRowsStay?: boolean;
}

/** 한 번 눌러 완료(완료한 할 일은 시작 전으로). 완료하면 "실행 취소"가 있는 안내를 띄운다. */
export const useToggleDone = ({ childRowsStay = false }: UseToggleDoneOptions = {}) => {
  const { user } = useAuthState();
  const uid = user?.uid;
  const queryClient = useQueryClient();
  const toast = useToast();
  const { mutate: updateTodo } = useUpdateTodo();
  const queryKey = ["todos", uid];
  const lastDone = useRef<{ id: string; at: number; rowsMoved: boolean } | null>(null);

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
      const last = lastDone.current;
      // 행이 옮겨 간 직후이거나 같은 행을 연달아 누른 것만 무시한다. 제자리에 있는 하위는 빠르게 이어서 체크할 수 있다.
      if (last && Date.now() - last.at < TAP_GUARD_MS && (last.rowsMoved || last.id === todo.id)) return;
      if (todo.status === "done") {
        // 방금 완료한 것을 직접 풀었으면 "완료했어요 · 실행 취소"가 더는 맞지 않는다.
        if (last?.id === todo.id) toast.hide();
        updateTodo({ id: todo.id, fields: { status: "todo", doneAt: null }, title: todo.title });
        return;
      }

      const readTodos = () => queryClient.getQueryData<Todo[]>(["todos", uid]) ?? [];
      const before = readTodos();
      const alsoDone = countAlsoDone(todo, before);
      // 하위가 제자리에 있는 화면이라도, 상위까지 완료되면 목록에서 카드가 통째로 사라진다.
      const rowsMoved = !childRowsStay || !todo.parentId || alsoDone > 0;
      lastDone.current = { id: todo.id, at: Date.now(), rowsMoved };
      updateTodo({ id: todo.id, fields: { status: "done", doneAt: new Date().toISOString() }, title: todo.title });
      toast.show(doneMessage(todo.title), describeAlsoDone(todo, alsoDone), {
        label: "실행 취소",
        onPress: () => {
          const writes = planDoneUndo(todo.id, before, readTodos());
          if (writes.length > 0) restore(writes);
          else toast.show("그 사이 바뀐 할 일이라 되돌리지 않았어요");
        },
      });
    },
    [childRowsStay, queryClient, restore, toast, uid, updateTodo],
  );
};
