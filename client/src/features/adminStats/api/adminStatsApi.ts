import {
  collection,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
} from "firebase/firestore";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { db } from "@/shared/lib/firestore";

/** 최신 days일치 일별 스냅샷(문서 ID = YYYY-MM-DD 내림차순). 없는 날은 결과에서 빠진다. */
export const listAdminStats = async (
  days: number,
): Promise<AdminStatsSnapshot[]> => {
  const snapshot = await getDocs(
    query(
      collection(db, "adminStats"),
      orderBy(documentId(), "desc"),
      limit(days),
    ),
  );
  return snapshot.docs.map((d) => d.data() as AdminStatsSnapshot);
};
