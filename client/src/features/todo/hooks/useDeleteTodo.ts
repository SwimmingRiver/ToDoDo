import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteTodo } from "../api";
import { refetchUnlessSaving } from "./updateTodoKey";

export const useDeleteTodo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteTodo(id),
    onSuccess: () => refetchUnlessSaving(queryClient),
  });
};
