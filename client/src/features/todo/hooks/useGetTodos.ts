import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Todo } from "../types";
import { getTodos } from "../api";
import { readKeepingUnsaved } from "./updateTodoKey";

export const useGetTodos = () => {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ["todos"],
    queryFn: () =>
      readKeepingUnsaved(queryClient, getTodos, (todos, keep) => {
        const shown = new Map(queryClient.getQueryData<Todo[]>(["todos"])?.map((t) => [t.id, t]));
        return todos.map((t) => keep(t, shown.get(t.id)));
      }),
  });
};
