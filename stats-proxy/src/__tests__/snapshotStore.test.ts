import { describe, it, expect, vi } from "vitest";
import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { writeSnapshot } from "../snapshotStore";

const snapshot = {
  version: 1,
  date: "2026-12-28",
  signups: { total: 3, google: 1 },
  todos: { created: 42 },
  meta: { generatedAt: "2026-12-28T15:10:00.000Z", durationMs: 120 },
} as unknown as AdminStatsSnapshot;

describe("writeSnapshot", () => {
  it("adminStats/{date}에 PATCH(updateMask 없음)하고 숫자·문자열·중첩을 인코딩한다", async () => {
    const fetchFn = vi.fn(async () => new Response("{}"));
    await writeSnapshot({
      projectId: "p",
      getToken: async () => "tok",
      snapshot,
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents/adminStats/2026-12-28");
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const { fields } = JSON.parse(init.body as string);
    expect(fields.version).toEqual({ integerValue: "1" });
    expect(fields.date).toEqual({ stringValue: "2026-12-28" });
    expect(fields.signups).toEqual({
      mapValue: { fields: { total: { integerValue: "3" }, google: { integerValue: "1" } } },
    });
    expect(fields.todos.mapValue.fields.created).toEqual({ integerValue: "42" });
    expect(fields.meta.mapValue.fields.generatedAt).toEqual({ stringValue: "2026-12-28T15:10:00.000Z" });
  });

  it("실패 응답은 HTTP 상태만 담아 throw한다", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 403 }));
    await expect(
      writeSnapshot({ projectId: "p", getToken: async () => "t", snapshot, fetchFn: fetchFn as unknown as typeof fetch }),
    ).rejects.toThrow("403");
  });
});
