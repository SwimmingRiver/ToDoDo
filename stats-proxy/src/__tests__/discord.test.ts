import { describe, it, expect, vi } from "vitest";
import { notifyFailure } from "../discord";

describe("notifyFailure", () => {
  it("날짜·단계·원인을 담고 멘션을 막는다", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 204 }));
    await notifyFailure("https://hook", "2026-12-28", "billing", "entitlements 조회 실패 (500)", fetchFn as unknown as typeof fetch);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hook");
    const body = JSON.parse(init.body as string);
    expect(body.content).toBe("관리자 통계 스냅샷 실패 (2026-12-28)\n단계: billing\n원인: entitlements 조회 실패 (500)");
    expect(body.allowed_mentions).toEqual({ parse: [] });
  });

  it("실패 응답이면 throw한다", async () => {
    const fetchFn = vi.fn(async () => new Response("x", { status: 500 }));
    await expect(notifyFailure("https://hook", "d", "s", "e", fetchFn as unknown as typeof fetch)).rejects.toThrow("500");
  });
});
