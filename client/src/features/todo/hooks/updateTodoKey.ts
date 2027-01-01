import type { QueryClient } from "@tanstack/react-query";

/** 할 일 수정·실행 취소 mutation이 함께 쓰는 키. 진행 중인 저장이 남았는지 셀 때 쓴다. */
export const UPDATE_TODO_KEY = ["updateTodo"];

/**
 * 같은 scope의 저장은 누른 순서대로 하나씩 실행된다(화면 반영은 바로 된다). editTodo는 서버를 읽은 뒤 쓰고
 * 읽는 횟수도 경우마다 달라서, 동시에 보내면 완료 직후 누른 "실행 취소"가 먼저 저장되고 완료가 덮을 수 있다.
 */
export const UPDATE_TODO_SCOPE = { id: "updateTodo" };

/**
 * 다른 저장이 남아 있을 때 다시 읽으면 아직 저장되지 않은 항목이 옛 상태로 돌아온다. 그 캐시로 다음
 * 하위를 체크하면 상위 상태까지 잘못 계산돼 저장된다. 마지막 저장이 끝났을 때만 읽는다(이때 자신도 1로 세어진다).
 */
export const refetchAfterLastSave = (queryClient: QueryClient): void => {
  if (queryClient.isMutating({ mutationKey: UPDATE_TODO_KEY }) > 1) return;
  void queryClient.invalidateQueries({ queryKey: ["todos"] });
  void queryClient.invalidateQueries({ queryKey: ["todoDetail"] });
};
