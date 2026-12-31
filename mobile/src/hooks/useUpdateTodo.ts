import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { planTodoUpdate, updateTodo, type Todo, type TodoFields } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { reportError } from "../shared/lib/sentry";
import { useToast } from "../shared/ui/toast/ToastProvider";
import { applyTodoWrites, refetchAfterLastSave, revertTodos } from "./todoCacheWrites";
import { UPDATE_TODO_KEY } from "./updateTodoKey";

type UpdatePayload = {
  id: string;
  fields: Partial<TodoFields> & { status?: Todo["status"]; doneAt?: string | null };
  title?: string;
};

/**
 * 할 일 수정. 상태 변경은 저장을 기다리지 않고 화면(캐시)에 먼저 반영하고, 실패하면 되돌린다.
 * 제목·날짜 등 다른 수정은 상세 화면이 저장이 끝난 뒤 닫히므로 먼저 반영하지 않는다.
 */
export const useUpdateTodo = () => {
  const { user } = useAuthState();
  const queryClient = useQueryClient();
  const toast = useToast();
  const queryKey = ["todos", user?.uid];
  /** 저장마다 화면을 바꾸기 전의 목록(mutationFn은 onMutate의 결과를 받지 못한다). */
  const beforeRef = useRef(new WeakMap<UpdatePayload, Todo[]>());

  return useMutation({
    mutationKey: UPDATE_TODO_KEY,
    mutationFn: async (payload: UpdatePayload) => {
      const { id, fields } = payload;
      // 상태 변경은 onMutate가 캐시를 이미 바꿨다. 바뀐 목록으로 계산하면 함께 완료할 하위가 이미
      // done이라 저장에서 빠지므로, 바꾸기 전 목록을 쓴다.
      const allTodos = beforeRef.current.get(payload) ?? queryClient.getQueryData<Todo[]>(queryKey);
      // 캐시가 아예 준비되지 않은 상태([] 아니라 undefined)에서 조용히 빈
      // 배열로 넘기면 부모-자식 캐스케이드가 에러 없이 스킵되어 상태가
      // 조용히 어긋난다. 호출 시점 실수를 바로 드러내기 위해 명시적으로 던진다.
      if (!allTodos) {
        throw new Error("todos 캐시가 아직 준비되지 않았습니다");
      }
      await updateTodo(db, id, fields, allTodos);
    },
    onMutate: async (payload: UpdatePayload) => {
      const { id, fields } = payload;
      if (fields.status === undefined || !queryClient.getQueryData(queryKey)) return undefined;
      // 진행 중인 재조회가 옛 값으로 덮어쓰지 않게 멈춘다. exact가 없으면 통계 쿼리까지 멈춘다.
      await queryClient.cancelQueries({ queryKey, exact: true });
      const previous = queryClient.getQueryData<Todo[]>(queryKey) ?? [];
      beforeRef.current.set(payload, previous);

      const writes = planTodoUpdate(id, fields, previous, new Date().toISOString());
      return { before: applyTodoWrites(queryClient, queryKey, writes) };
    },
    onError: (error, { fields }, context) => {
      if (context) revertTodos(queryClient, queryKey, context.before);
      // 보고와 상태 변경 실패 안내는 여기서 한 번만 한다(목록·오늘·상세가 모두 이 경로).
      // 호출부의 mutate 콜백은 연달아 부르면 마지막 것만 실행돼 앞선 실패가 조용히 사라진다.
      // 상태가 아닌 수정(상세 저장)의 안내는 화면이 맡는다.
      reportError(error);
      if (fields.status !== undefined) {
        toast.show("상태를 바꾸지 못했어요", "잠시 후 다시 시도해주세요");
      }
    },
    onSettled: () => refetchAfterLastSave(queryClient, queryKey),
  });
};
