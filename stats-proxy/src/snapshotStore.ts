import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import type { FirestoreValue } from "./firestoreValue";

/** 스냅샷 값 → Firestore REST 값. 음이 아닌 정수는 integerValue(문자열), 문자열은 stringValue, 객체는 mapValue. */
const toFirestoreValue = (v: unknown): FirestoreValue => {
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "number") {
    if (!Number.isInteger(v) || v < 0) throw new Error("스냅샷에는 음이 아닌 정수만 허용돼요");
    return { integerValue: String(v) };
  }
  if (v && typeof v === "object") {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, child] of Object.entries(v)) fields[k] = toFirestoreValue(child);
    return { mapValue: { fields } };
  }
  throw new Error("지원하지 않는 스냅샷 값이에요");
};

/**
 * adminStats/{date} 문서를 통째로 덮어쓴다(PATCH, updateMask 없음) — 재실행해도 결과가 같다.
 * 오류 메시지에는 HTTP 상태만 담는다.
 */
export async function writeSnapshot(args: {
  projectId: string;
  getToken: () => Promise<string>;
  snapshot: AdminStatsSnapshot;
  fetchFn?: typeof fetch;
}): Promise<void> {
  const { projectId, getToken, snapshot } = args;
  const fetchFn: typeof fetch = args.fetchFn ?? ((input, init) => fetch(input, init));
  const token = await getToken();
  const fields = (toFirestoreValue(snapshot) as { mapValue: { fields: Record<string, FirestoreValue> } }).mapValue
    .fields;
  const res = await fetchFn(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/adminStats/${snapshot.date}`,
    {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fields }),
    },
  );
  if (!res.ok) throw new Error(`스냅샷 저장 실패 (${res.status})`);
}
