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

/** sinceDate(YYYY-MM-DD) 이후 일별 스냅샷(문서 ID = 날짜, 최신순). 없는 날은 결과에서 빠진다. */
export const listAdminStats = async (
  sinceDate: string,
): Promise<AdminStatsSnapshot[]> => {
  // 문서 ID 범위 조건과 문서 ID 내림차순 정렬을 같이 쓰면 Firestore가 거부한다
  // ("descending key scans" 미지원, failed-precondition). 오름차순으로 받아 뒤집는다.
  const snapshot = await getDocs(
    query(
      collection(db, "adminStats"),
      where(documentId(), ">=", sinceDate),
      orderBy(documentId(), "asc"),
    ),
  );
  return snapshot.docs.map((d) => d.data() as AdminStatsSnapshot).reverse();
};
