import { useQuery } from "@tanstack/react-query";
import { getArchivedTodos } from "@tododo/core";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { ARCHIVED_TODOS_KEY } from "./archivedTodosKey";

/**
 * `완료` 탭을 처음 열 때만(enabled) 보관분을 1회 읽는다. 보관함은 읽기 전용이라 오래 신선하다.
 * gcTime도 Infinity: 완료 탭을 떠나면 관찰자가 없어지는데, 기본 gcTime(5분)이면 다시 열 때
 * 보관 문서 전체를 또 읽는다.
 */
export const useArchivedTodos = (enabled: boolean) => {
  const { user } = useAuthState();
  const uid = user?.uid;

  return useQuery({
    queryKey: [...ARCHIVED_TODOS_KEY, uid],
    queryFn: () => getArchivedTodos(db, uid!),
    enabled: enabled && !!uid,
    staleTime: Infinity,
    gcTime: Infinity,
  });
};
