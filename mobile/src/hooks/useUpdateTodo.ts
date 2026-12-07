import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateTodo, type Todo, type TodoFields } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { reportError } from "../shared/lib/sentry";

type UpdatePayload = {
  id: string;
  fields: Partial<TodoFields> & { status?: Todo["status"]; doneAt?: string | null };
  title?: string;
};

export const useUpdateTodo = () => {
  const { user } = useAuthState();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, fields }: UpdatePayload) => {
      const allTodos = queryClient.getQueryData<Todo[]>(["todos", user?.uid]);
      // 캐시가 아예 준비되지 않은 상태([] 아니라 undefined)에서 조용히 빈
      // 배열로 넘기면 부모-자식 캐스케이드가 에러 없이 스킵되어 상태가
      // 조용히 어긋난다. 호출 시점 실수를 바로 드러내기 위해 명시적으로 던진다.
      if (!allTodos) {
        throw new Error("todos 캐시가 아직 준비되지 않았습니다");
      }
      await updateTodo(db, id, fields, allTodos);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["todos", user?.uid] });
    },
    // 실패는 여기서 한 번만 보고한다(목록·오늘·상세의 상태 변경 mutate가 모두 이 경로).
    // 사용자 안내는 화면마다 다르므로 호출부가 맡는다. 호출부 catch에서 다시 보고하지 않는다.
    onError: (error) => {
      reportError(error);
    },
  });
};
