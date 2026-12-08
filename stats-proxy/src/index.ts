import type { Env } from "./env";
import { runSnapshot } from "./runSnapshot";

export default {
  // HTTP 경로 없음 — 크론 전용 Worker.
  async fetch(_request: Request): Promise<Response> {
    return new Response("Not Found", { status: 404 });
  },
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runSnapshot(env, new Date(event.scheduledTime)));
  },
};
