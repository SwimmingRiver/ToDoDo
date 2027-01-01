import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateTodoDueAt } from "../api";
import { refetchUnlessSaving } from "./updateTodoKey";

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
    onSuccess: () => refetchUnlessSaving(queryClient),
  });
};
