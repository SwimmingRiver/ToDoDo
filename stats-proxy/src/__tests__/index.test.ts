import { describe, it, expect, vi } from "vitest";

const runSnapshot = vi.fn(async () => ({ ok: true as const, date: "d" }));
vi.mock("../runSnapshot", () => ({ runSnapshot: (...a: unknown[]) => (runSnapshot as any)(...a) }));

import worker from "../index";
import type { Env } from "../env";

const env = {} as Env;

describe("stats-proxy 엔트리", () => {
  it("fetch는 어떤 요청이든 404", async () => {
    for (const [path, method] of [["/", "GET"], ["/stats", "POST"]]) {
      const res = await worker.fetch(new Request(`https://x.test${path}`, { method }));
      expect(res.status).toBe(404);
    }
  });

  it("scheduled는 scheduledTime으로 runSnapshot을 waitUntil에 넘긴다", async () => {
    const waitUntil = vi.fn();
    const t = Date.parse("2026-12-28T15:10:00Z");
    await worker.scheduled({ scheduledTime: t } as ScheduledController, env, { waitUntil } as unknown as ExecutionContext);
    expect(runSnapshot).toHaveBeenCalledTimes(1);
    const [e, now] = runSnapshot.mock.calls[0] as unknown as [Env, Date];
    expect(e).toBe(env);
    expect(now.getTime()).toBe(t);
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });
});
