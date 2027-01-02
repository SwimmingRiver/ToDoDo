import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";
import { getTodoDetail } from "../api";
import { readKeepingUnsaved } from "./updateTodoKey";

/**
 * 다시 불러와도 소용없는 오류인지. Firestore 규칙은 없는 문서를 읽으면 "없음" 대신
 * permission-denied를 돌려주므로(규칙이 resource.data를 읽는다) 그것도 없는 할 일로 본다.
 */
const isMissingTodoError = (error: unknown) => {
  if (!(error instanceof Error)) return false;
  return (
    error.message === "Todo not found" ||
    error.message === "Forbidden" ||
    (error as { code?: unknown }).code === "permission-denied"
  );
};

export const useTodoDetail = ({ id }: { id: string }) => {
  const queryClient = useQueryClient();
  const { data: todo, error, isError, refetch } = useQuery({
    queryKey: ["todoDetail", id],
    queryFn: () =>
      readKeepingUnsaved(
        queryClient,
        () => getTodoDetail(id),
        // 처음 여는 상세는 화면 값이 없다. 목록에서 방금 완료한 할 일이 미완료로 보이지 않게 목록의 값을 쓴다.
        (todo, keep) =>
          keep(
            todo,
            queryClient.getQueryData<Todo>(["todoDetail", id]) ??
              queryClient.getQueryData<Todo[]>(["todos"])?.find((t) => t.id === id),
          ),
      ),
    retry: (failureCount, err) => !isMissingTodoError(err) && failureCount < 3,
  });
  return { todo, isError, isMissing: isMissingTodoError(error), refetch };
};
