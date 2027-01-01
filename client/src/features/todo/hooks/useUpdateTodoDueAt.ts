import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";
import { updateTodoDueAt } from "../api";
import { refetchTodos } from "./updateTodoKey";

export const useUpdateTodoDueAt = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      dueAt,
      startAt,
    }: {
      id: string;
      dueAt: string | null;
      startAt?: string | null;
    }) => updateTodoDueAt(id, dueAt, startAt),
    onSuccess: (_result, { id, dueAt, startAt }) => {
      // 다른 저장을 기다렸다 다시 읽는 동안 옛 날짜가 보이지 않게 먼저 반영한다.
      queryClient.setQueryData<Todo[]>(["todos"], (todos) =>
        todos?.map((t) => (t.id === id ? { ...t, dueAt, ...(startAt !== undefined && { startAt }) } : t)),
      );
      void refetchTodos(queryClient);
    },
  });
};
