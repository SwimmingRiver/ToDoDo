import { MutationObserver, type QueryClient } from "@tanstack/react-query";
import { UPDATE_TODO_KEY, trackSave, type SaveScope } from "../updateTodoKey";

/** 훅처럼 mutation으로 저장을 시작하고, 끝내는 함수를 돌려준다. */
export const startSave = async (client: QueryClient, family: string, scope?: SaveScope) => {
  let finish!: () => void;
  const saving = new Promise<void>((resolve) => (finish = resolve));
  let done!: Promise<void>;
  await new Promise<void>((tracked) => {
    done = new MutationObserver(client, {
      mutationKey: UPDATE_TODO_KEY,
      mutationFn: () => saving,
      onMutate: () => {
        const finishSave = trackSave(client, family, scope);
        tracked();
        return finishSave;
      },
      onSettled: (_data, _error, _variables, finishSave) => finishSave?.(),
    }).mutate();
  });
  return async () => {
    finish();
    await done;
  };
};
