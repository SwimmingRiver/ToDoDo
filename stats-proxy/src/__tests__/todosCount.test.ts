import { describe, it, expect, vi } from "vitest";
import { kstDayRange } from "@tododo/core/dist/adminStats/index.js";
import { countTodosCreated } from "../todosCount";

describe("countTodosCreated", () => {
  it("createdAt 범위 count 집계를 POST하고 n을 숫자로 돌려준다", async () => {
    const day = kstDayRange(new Date("2026-12-28T15:10:00Z"));
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify([{ result: { aggregateFields: { n: { integerValue: "42" } } } }])),
    );
    const n = await countTodosCreated({
      projectId: "p",
      getToken: async () => "tok",
      day,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(n).toBe(42);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents:runAggregationQuery");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(init.body as string);
    const q = body.structuredAggregationQuery;
    expect(q.structuredQuery.from).toEqual([{ collectionId: "todos" }]);
    expect(q.aggregations).toEqual([{ alias: "n", count: {} }]);
    const filters = q.structuredQuery.where.compositeFilter;
    expect(filters.op).toBe("AND");
    expect(filters.filters.map((f: any) => f.fieldFilter)).toEqual([
      {
        field: { fieldPath: "createdAt" },
        op: "GREATER_THAN_OR_EQUAL",
        value: { stringValue: new Date(day.startMs).toISOString() },
      },
      { field: { fieldPath: "createdAt" }, op: "LESS_THAN", value: { stringValue: new Date(day.endMs).toISOString() } },
    ]);
  });

  it("실패 응답은 HTTP 상태만 담아 throw한다", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 503 }));
    await expect(
      countTodosCreated({
        projectId: "p",
        getToken: async () => "t",
        day: kstDayRange(new Date()),
        fetchFn: fetchFn as unknown as typeof fetch,
      }),
    ).rejects.toThrow("503");
  });

  it("집계 값이 없거나 숫자가 아니면 0 대신 형식 오류로 throw한다", async () => {
    for (const body of [[{ result: { aggregateFields: {} } }], [], [{ result: { aggregateFields: { n: { integerValue: "abc" } } } }]]) {
      const fetchFn = vi.fn(async () => new Response(JSON.stringify(body)));
      await expect(
        countTodosCreated({
          projectId: "p",
          getToken: async () => "t",
          day: kstDayRange(new Date()),
          fetchFn: fetchFn as unknown as typeof fetch,
        }),
      ).rejects.toThrow("todos 집계 응답 형식 오류");
    }
  });
});
