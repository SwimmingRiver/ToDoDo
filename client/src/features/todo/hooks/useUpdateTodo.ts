import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";
import { editTodo, calcParentStatus } from "../api";
import { resolveDoneAt } from "../utils/doneAt";
import { UPDATE_TODO_KEY, enqueueSave, familyId, revertTodos, syncDetailStatus, trackSave } from "./updateTodoKey";

interface UseUpdateTodoOptions {
  /** 상태만 바꾸는 곳. 넘긴 할 일의 나머지 필드는 저장하지 않아, 그 사이 바뀐 날짜·순서를 옛 값으로 덮지 않는다. */
  statusOnly?: boolean;
  /**
   * 상위를 완료해 함께 완료되는 하위를 바뀌기 전 값으로 알려 준다. 서버 기준이라 이 화면이 아직 모르는 하위도 들어 있다.
   * @param parent mutate에 넘긴 바로 그 객체
   */
  onChildrenCompleted?: (parent: Todo, children: Todo[]) => void;
}

export const useUpdateTodo = ({ statusOnly = false, onChildrenCompleted }: UseUpdateTodoOptions = {}) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: UPDATE_TODO_KEY,
    mutationFn: (todo: Todo) => {
      const allTodos = queryClient.getQueryData<Todo[]>(["todos"]) ?? [];
      return enqueueSave(queryClient, familyId(todo), (onSent) =>
        editTodo(todo, allTodos, {
          statusOnly,
          onSent: (completedChildren) => {
            onChildrenCompleted?.(todo, completedChildren);
            onSent();
          },
        }),
      );
    },
    onMutate: (updatedTodo) => {
      // 진행 중인 목록 읽기는 취소하지 않는다. 취소하면 방금 추가하거나 지운 할 일이 마지막 저장이 끝날 때까지
      // 반영되지 않는다. 늦게 온 응답이 이 변경을 덮는 것은 readKeepingUnsaved가 막는다.
      const previous = queryClient.getQueryData<Todo[]>(["todos"]);

      // 상세는 다른 캐시를 본다. 여기서 같이 바꾸지 않으면, 상세에서 상태를 바꾼 직후
      // (다시 읽어오기 전) "저장"을 눌렀을 때 옛 상태가 함께 저장돼 변경이 되돌아간다.
      const detailKey = ["todoDetail", updatedTodo.id];
      const previousDetail = queryClient.getQueryData<Todo>(detailKey);
      queryClient.setQueryData<Todo>(detailKey, (old) =>
        old && {
          ...old,
          ...updatedTodo,
          doneAt: resolveDoneAt(old, updatedTodo.status, new Date().toISOString()),
        },
      );

      queryClient.setQueryData<Todo[]>(["todos"], (old = []) => {
        const now = new Date().toISOString();
        // 완료 시각은 editTodo와 같은 규칙으로 정한다 — 호출부는 status만 넘기는 경우가 많다.
        let next = old.map((t) =>
          t.id === updatedTodo.id
            ? { ...t, ...updatedTodo, doneAt: resolveDoneAt(t, updatedTodo.status, now) }
            : t,
        );

        // 상위 done → 하위 전부 done. 이미 완료된 하위는 완료 시각을 보존한다.
        if (updatedTodo.status === "done") {
          next = next.map((t) =>
            t.parentId === updatedTodo.id && t.status !== "done"
              ? { ...t, status: "done" as const, doneAt: now }
              : t,
          );
        }

        // 하위 변경 → 상위 상태 재계산
        if (updatedTodo.parentId) {
          const siblings = next.filter(
            (t) => t.parentId === updatedTodo.parentId,
          );
          const { status: newParentStatus } = calcParentStatus(siblings);
          next = next.map((t) =>
            t.id === updatedTodo.parentId
              ? { ...t, status: newParentStatus, doneAt: resolveDoneAt(t, newParentStatus, now) }
              : t,
          );
        }

        return next;
      });

      const current = new Map(queryClient.getQueryData<Todo[]>(["todos"])?.map((t) => [t.id, t]));
      const before = new Map(
        previous?.filter((t) => current.get(t.id) !== t).map((t) => [t.id, t]),
      );
      syncDetailStatus(
        queryClient,
        [...before.keys()].filter((id) => id !== updatedTodo.id).flatMap((id) => current.get(id) ?? []),
      );
      const finishSave = trackSave(queryClient, familyId(updatedTodo), statusOnly ? "status" : "all");
      return { before, previousDetail, finishSave };
    },
    onError: (_err, todo, context) => {
      revertTodos(queryClient, context?.before);
      if (context?.previousDetail) {
        queryClient.setQueryData(["todoDetail", todo.id], context.previousDetail);
      }
    },
    // 상세 페이지(useTodoDetail)는 목록과 별도의 쿼리 키(["todoDetail", id])를 쓴다.
    // ["todos"]만 무효화하면, 상세 페이지에서 저장 후 같은 항목을 staleTime(1분)
    // 안에 다시 열었을 때 무효화되지 않은 캐시가 "신선하다"고 판단되어 재조회 없이
    // 그대로 재사용된다 — 방금 저장한 필드(예: description)가 화면에 반영되지 않는
    // 버그의 원인이었다. ["todoDetail"]은 id 없이 prefix로 넘겨 해당 todo를 보고
    // 있던 모든 상세 쿼리를 함께 무효화한다.
    onSettled: (_data, _error, _todo, context) => context?.finishSave(),
  });
};
