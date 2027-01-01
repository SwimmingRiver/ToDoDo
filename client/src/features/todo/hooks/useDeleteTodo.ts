import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";
import { deleteTodo } from "../api";
import { refetchTodos } from "./updateTodoKey";

export const useDeleteTodo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteTodo(id),
    onSuccess: (_result, id) => {
      // 다른 저장을 기다렸다 다시 읽는 동안 지운 할 일이 남아 보이지 않게 먼저 뺀다(하위도 함께 지워진다).
      queryClient.setQueryData<Todo[]>(["todos"], (todos) =>
        todos?.filter((t) => t.id !== id && t.parentId !== id),
      );
      void refetchTodos(queryClient);
    },
  });
};
