import {
  collection,
  documentId,
  getDocs,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { db } from "@/shared/lib/firestore";

/** sinceDate(YYYY-MM-DD) 이후 일별 스냅샷(문서 ID = 날짜, 내림차순). 없는 날은 결과에서 빠진다. */
export const listAdminStats = async (
  sinceDate: string,
): Promise<AdminStatsSnapshot[]> => {
  const snapshot = await getDocs(
    query(
      collection(db, "adminStats"),
      where(documentId(), ">=", sinceDate),
      orderBy(documentId(), "desc"),
    ),
  );
  return snapshot.docs.map((d) => d.data() as AdminStatsSnapshot);
};
