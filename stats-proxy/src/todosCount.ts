import type { KstDayRange } from "@tododo/core/dist/adminStats/index.js";

/**
 * D일(KST)에 생성된 todos 개수를 Firestore 집계 쿼리(count)로 센다. 문서를 읽지 않는다.
 * createdAt은 ISO 문자열로 저장돼 있어 stringValue 비교로 범위를 건다. 오류 메시지에는 HTTP 상태만 담는다.
 */
export async function countTodosCreated(args: {
  projectId: string;
  getToken: () => Promise<string>;
  day: KstDayRange;
  fetchFn?: typeof fetch;
}): Promise<number> {
  const { projectId, getToken, day } = args;
  // 전역 fetch 직접 대입 금지(Illegal invocation) — 감싸서 호출한다.
  const fetchFn: typeof fetch = args.fetchFn ?? ((input, init) => fetch(input, init));
  const token = await getToken();
  const field = { fieldPath: "createdAt" };
  const res = await fetchFn(
    `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runAggregationQuery`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredAggregationQuery: {
          structuredQuery: {
            from: [{ collectionId: "todos" }],
            where: {
              compositeFilter: {
                op: "AND",
                filters: [
                  {
                    fieldFilter: {
                      field,
                      op: "GREATER_THAN_OR_EQUAL",
                      value: { stringValue: new Date(day.startMs).toISOString() },
                    },
                  },
                  {
                    fieldFilter: {
                      field,
                      op: "LESS_THAN",
                      value: { stringValue: new Date(day.endMs).toISOString() },
                    },
                  },
                ],
              },
            },
          },
          aggregations: [{ alias: "n", count: {} }],
        },
      }),
    },
  );
  if (!res.ok) throw new Error(`todos 집계 실패 (${res.status})`);
  const body = (await res.json()) as Array<{ result?: { aggregateFields?: { n?: { integerValue?: string } } } }>;
  const raw = body[0]?.result?.aggregateFields?.n?.integerValue;
  const n = raw === undefined ? NaN : Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error("todos 집계 응답 형식 오류");
  return n;
}
