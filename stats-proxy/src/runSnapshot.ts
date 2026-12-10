import { kstDayRange, type AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { fetchUserStats, parseExcludedUids } from "./authUsers";
import { createBillingCounter, scanEntitlements } from "./billing";
import { notifyFailure, notifySummary } from "./discord";
import type { Env } from "./env";
import { GoogleTokenProvider, parseServiceAccount } from "./googleAuth";
import { writeSnapshot } from "./snapshotStore";
import { countTodosCreated } from "./todosCount";

export type SnapshotStep = "token" | "users" | "billing" | "todos" | "build" | "write" | "unknown";

class StepError extends Error {
  constructor(
    readonly step: SnapshotStep,
    message: string,
  ) {
    super(message);
  }
}

/** 단계 이름을 붙여 실패시킨다. 메시지엔 원인 메시지(HTTP 상태 수준)만 담긴다. */
const step = async <T>(name: SnapshotStep, fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    // res.json() SyntaxError는 응답 본문 조각을 메시지에 담을 수 있어 고정 문구로 바꾼다.
    if (e instanceof SyntaxError) throw new StepError(name, `${name} 응답 형식 오류`);
    throw new StepError(name, e instanceof Error ? e.message : String(e));
  }
};

/**
 * 어제(KST) 지표를 모아 adminStats/{date}에 저장한다. 절대 throw하지 않고 결과를 돌려준다.
 * 성공하면 저장 뒤 Discord로 숫자 요약을 보낸다. 어느 단계든 실패하면 문서를 쓰지 않고
 * (부분 스냅샷 금지) Discord로 실패를 알린다. 알림 실패는 어느 쪽이든 삼킨다.
 */
export async function runSnapshot(
  env: Env,
  now: Date,
  deps: { fetchFn?: typeof fetch; nowMs?: () => number; clockMs?: () => number } = {},
): Promise<{ ok: true; date: string } | { ok: false; date: string; step: SnapshotStep; error: string }> {
  const fetchFn: typeof fetch = deps.fetchFn ?? ((input, init) => fetch(input, init));
  // nowMs: 결제 유효성 판단용 "지금". clockMs: 실제 시계(generatedAt·durationMs 전용).
  const nowMs = deps.nowMs ?? (() => now.getTime());
  const clockMs = deps.clockMs ?? Date.now;
  const projectId = env.FIREBASE_PROJECT_ID;
  let date = "unknown";

  try {
    const startedAt = clockMs();
    const day = await step("build", async () => {
      if (Number.isNaN(now.getTime())) throw new Error("실행 시각이 올바르지 않음");
      return kstDayRange(now);
    });
    date = day.date;
    // 자격 증명 오류가 users 단계로 오인되지 않게 먼저 토큰을 한 번 받아 둔다(인스턴스에 캐시됨).
    const getToken = await step("token", async () => {
      const provider = new GoogleTokenProvider(parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT), fetchFn);
      await provider.getToken();
      return () => provider.getToken();
    });
    const excluded = parseExcludedUids(env.EXCLUDED_UIDS);

    const [userStats, billing, created] = await Promise.all([
      step("users", () => fetchUserStats({ projectId, getToken, day, excluded, fetchFn })),
      step("billing", async () => {
        const counter = createBillingCounter(day, nowMs(), excluded);
        await scanEntitlements({ projectId, getToken, fetchFn, onDoc: counter.add });
        return counter.result();
      }),
      step("todos", () => countTodosCreated({ projectId, getToken, day, fetchFn })),
    ]);

    const snapshot = await step("build", async (): Promise<AdminStatsSnapshot> => ({
      version: 1,
      date: day.date,
      ...userStats,
      billing,
      todos: { created },
      meta: {
        generatedAt: new Date(startedAt).toISOString(),
        durationMs: Math.max(0, Math.round(clockMs() - startedAt)),
      },
    }));
    await step("write", () => writeSnapshot({ projectId, getToken, snapshot, fetchFn }));
    // 문서는 이미 저장됐으므로 요약 전송 실패는 결과를 바꾸지 않는다(로그만).
    if (env.DISCORD_WEBHOOK_URL) {
      try {
        await notifySummary(env.DISCORD_WEBHOOK_URL, snapshot, fetchFn);
      } catch (notifyError) {
        console.error(notifyError instanceof Error ? notifyError.message : "Discord 요약 실패");
      }
    }
    return { ok: true, date };
  } catch (e) {
    const failedStep: SnapshotStep = e instanceof StepError ? e.step : "unknown";
    const error = e instanceof Error ? e.message : String(e);
    console.error(`관리자 통계 스냅샷 실패 (${date}) 단계=${failedStep} 원인=${error}`);
    if (env.DISCORD_WEBHOOK_URL) {
      try {
        await notifyFailure(env.DISCORD_WEBHOOK_URL, date, failedStep, error, fetchFn);
      } catch (notifyError) {
        console.error(notifyError instanceof Error ? notifyError.message : "Discord 알림 실패");
      }
    } else {
      console.error("DISCORD_WEBHOOK_URL이 없어 알림을 건너뛰었어요");
    }
    return { ok: false, date, step: failedStep, error };
  }
}
