import { useCallback, useState } from "react";
import { useToast } from "../shared/ui/toast/ToastProvider";

type Refetch = () => Promise<{ isError: boolean }>;

/**
 * 당겨서 새로고침. 쿼리의 isRefetching이 아니라 따로 둔 refreshing을 쓰는 이유는, 저장 뒤의
 * 자동 재조회 때는 스피너가 나오지 않고 사용자가 당겼을 때만 나오게 하기 위해서다.
 * 실패하면 보이던 목록은 그대로 두고 알리기만 한다(refetch는 실패해도 throw하지 않는다).
 */
export const usePullToRefresh = (refetch: Refetch) => {
  const toast = useToast();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const { isError } = await refetch();
    setRefreshing(false);
    if (isError) {
      toast.show("새로고침하지 못했어요", "네트워크 연결을 확인하고 다시 시도해주세요");
    }
  }, [refetch, toast]);

  return { refreshing, onRefresh };
};
