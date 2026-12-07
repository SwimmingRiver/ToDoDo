import { useQuery } from "@tanstack/react-query";
import { listAdminStats } from "../api";

/** 운영자만 조회한다(비운영자는 쿼리 자체를 보내지 않음). */
export const useAdminStats = (isOperator: boolean, days: number) =>
  useQuery({
    queryKey: ["adminStats", days],
    queryFn: () => listAdminStats(days),
    enabled: isOperator,
  });
