import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteRecurringSeries } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { ARCHIVED_TODOS_KEY } from "./archivedTodosKey";

export const useDeleteRecurringSeries = () => {
  const { user } = useAuthState();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (recurrenceId: string) => deleteRecurringSeries(db, user!.uid, recurrenceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["todos", user?.uid] });
      // 시리즈 삭제는 보관된 회차까지 지우므로 완료 탭의 보관분도 다시 읽어야 한다.
      queryClient.invalidateQueries({ queryKey: [...ARCHIVED_TODOS_KEY, user?.uid] });
    },
  });
};
