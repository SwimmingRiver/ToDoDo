import { useCallback, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Sentry from "@sentry/react";
import { planDoneUndo, planTodoUpdate, type TodoWrite } from "@tododo/core/dist/api/todoApi.js";
import { useToast } from "@/shared/ui/toast/useToast";
import type { Todo } from "../types";
import { getChildrenFromServer, writeTodoStatuses } from "../api";
import {
  UPDATE_TODO_KEY,
  enqueueSave,
  familyId,
  revertTodos,
  snapshotById,
  trackSave,
} from "./updateTodoKey";
import { useUpdateTodo } from "./useUpdateTodo";

/** 완료하거나 푼 행이 사라지면 아래 행이 그 자리로 올라온다. 이어진 클릭이 다음 할 일까지 바꾸지 않게 무시하는 시간. */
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

interface DoneUndo {
  todo: Todo;
  /** 되돌릴 완료. 저장하려고 넘긴 바로 그 객체라, 같은 할 일의 다른 완료와 섞이지 않는다. */
  completion: Todo;
  /** 완료를 누르기 직전 목록 */
  before: Todo[];
  /** 실행 취소를 누른 순간의 목록 */
  current: Todo[];
  /** 화면에 바로 반영할 변경 */
  writes: TodoWrite[];
}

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
  // 상위를 완료할 때 서버에서 함께 완료된 하위(바뀌기 전 값). 화면 목록이 낡았으면 여기에만 있는 하위가 있다.
  const completedChildren = useRef(new WeakMap<Todo, Todo[]>());
  const { mutateAsync: updateTodo } = useUpdateTodo({
    statusOnly: true,
    onChildrenCompleted: (completion, children) => completedChildren.current.set(completion, children),
  });
  const lastClick = useRef<{ id: string; at: number; rowsMoved: boolean } | null>(null);
  const doneToast = useRef<{ toastId: string; todoId: string } | null>(null);

  const dismissDoneToast = useCallback(() => {
    if (doneToast.current) dismiss(doneToast.current.toastId);
    doneToast.current = null;
  }, [dismiss]);

  const { mutate: restore } = useMutation({
    mutationKey: UPDATE_TODO_KEY,
    mutationFn: ({ todo, completion, before, current }: DoneUndo) =>
      enqueueSave(queryClient, familyId(todo), async (onSent) => {
        const { parentId } = todo;
        const familyParentId = parentId ?? todo.id;
        const isChild = (t: Todo) => t.parentId === familyParentId;
        // 완료가 실제로 바꾼 하위만 되돌린다. 화면이 몰랐던 하위는 되돌리고, 다른 기기에서 이미 완료한 하위는 둔다.
        const completed = new Map(completedChildren.current.get(completion)?.map((t) => [t.id, t]));
        // 화면 목록에는 끝내 실패한 형제의 완료가 섞여 있을 수 있어 서버에 저장된 하위로 다시 계산한다.
        // 연결이 불안정해 읽지 못하면 아는 것만으로 되돌린다. 쓰기는 Firestore가 연결될 때까지 들고 있다가 보낸다.
        const children = await getChildrenFromServer(familyParentId).catch(() => [
          ...current.filter((t) => isChild(t) && !completed.has(t.id)),
          ...[...completed.values()].map((t) => ({ ...t, status: "done" as const })),
        ]);
        const replaceChildren = (todos: Todo[], rows: Todo[]) => [...todos.filter((t) => !isChild(t)), ...rows];
        if (parentId) {
          const own = current.filter((t) => t.id === todo.id);
          const siblings = children.filter((t) => t.id !== todo.id);
          return writeTodoStatuses(planDoneUndo(todo.id, before, replaceChildren(current, [...own, ...siblings])), onSent);
        }
        const childrenBefore = children.map((t) => completed.get(t.id) ?? t);
        const writes = planDoneUndo(
          todo.id,
          replaceChildren(before, childrenBefore),
          replaceChildren(current, children),
        );
        return writeTodoStatuses(writes, onSent);
      }),
    onMutate: ({ todo, writes }) => {
      const updatesById = new Map(writes.map((write) => [write.id, write.updates]));
      const before = snapshotById(
        queryClient.getQueryData<Todo[]>(["todos"]) ?? [],
        new Set(updatesById.keys()),
      );
      queryClient.setQueryData<Todo[]>(["todos"], (todos) =>
        todos?.map((t) => ({ ...t, ...updatesById.get(t.id) })),
      );
      writes.forEach(({ id, updates }) =>
        queryClient.setQueryData<Todo>(["todoDetail", id], (old) => old && { ...old, ...updates }),
      );
      return { before, finishSave: trackSave(queryClient, familyId(todo)) };
    },
    onError: (error, _variables, context) => {
      revertTodos(queryClient, context?.before);
      Sentry.captureException(error, { tags: { feature: "doneUndo" } });
      showError("되돌리지 못했어요", "잠시 후 다시 시도해 주세요");
    },
    onSettled: (_data, _error, _variables, context) => context?.finishSave(),
  });

  const toggleDone = useCallback(
    (row: Todo) => {
      const last = lastClick.current;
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
        if (doneToast.current?.todoId === todo.id) dismissDoneToast();
        // 하위를 풀면 완료였던 상위도 풀려, 완료 목록에 있던 카드가 통째로 옮겨 간다.
        const parentWasDone = before.find((t) => t.id === todo.parentId)?.status === "done";
        lastClick.current = {
          id: todo.id,
          at: Date.now(),
          rowsMoved: !childRowsStay || !todo.parentId || parentWasDone,
        };
        save({ ...todo, status: "todo", doneAt: null });
        return;
      }

      const alsoDone = countAlsoDone(todo, before);
      // 하위가 제자리에 있는 화면이라도, 상위까지 완료되면 목록에서 카드가 통째로 사라진다.
      const rowsMoved = !childRowsStay || !todo.parentId || alsoDone > 0;
      lastClick.current = { id: todo.id, at: Date.now(), rowsMoved };

      // 토스트가 퇴장하는 동안 버튼이 남아 두 번 눌릴 수 있어 한 번만 실행한다.
      let undone = false;
      const completion: Todo = { ...todo, status: "done", doneAt: new Date().toISOString() };
      dismissDoneToast();
      const toastId = success(doneMessage(todo.title), describeAlsoDone(todo, alsoDone), {
        duration: UNDO_TOAST_DURATION,
        action: {
          label: "실행 취소",
          onClick: () => {
            if (undone) return;
            undone = true;
            const current = readTodos();
            const writes = planDoneUndo(todo.id, before, current);
            if (writes.length > 0) restore({ todo, completion, before, current, writes });
            else info("그 사이 바뀐 할 일이라 되돌리지 않았어요");
          },
        },
      });
      doneToast.current = { toastId, todoId: todo.id };

      // 완료가 저장되지 않았으면 "완료했어요"를 남겨 두지 않는다.
      save(completion, () => dismiss(toastId));
    },
    [childRowsStay, dismiss, dismissDoneToast, info, queryClient, restore, showError, success, updateTodo],
  );

  return { toggleDone, dismissDoneToast };
};
