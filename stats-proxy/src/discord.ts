import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";

/** 웹훅으로 content를 보낸다. 멘션 파싱을 막고, 2xx가 아니면 throw한다(호출 쪽에서 삼킨다). */
async function postWebhook(webhookUrl: string, content: string, fetchFn: typeof fetch): Promise<void> {
  const res = await fetchFn(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  if (!res.ok) throw new Error(`Discord 알림 실패 (${res.status})`);
}

/**
 * 스냅샷 실패를 Discord 웹훅으로 알린다. 날짜·단계·원인(HTTP 상태 수준)만 담고 uid·이메일은 받지 않는다.
 * 2xx가 아니면 throw한다(호출 쪽에서 삼킨다).
 */
export async function notifyFailure(
  webhookUrl: string,
  date: string,
  step: string,
  detail: string,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): Promise<void> {
  await postWebhook(webhookUrl, `관리자 통계 스냅샷 실패 (${date})\n단계: ${step}\n원인: ${detail}`, fetchFn);
}

const total = (o: Record<string, number>): number => Object.values(o).reduce((a, n) => a + n, 0);

/**
 * 저장에 성공한 스냅샷의 숫자 요약을 보낸다. 집계 숫자만 담고 uid·이메일은 없다.
 * 매일 오는 이 메시지가 "크론이 정상 실행됐다"는 신호도 겸한다. 2xx가 아니면 throw한다.
 */
export async function notifySummary(
  webhookUrl: string,
  s: AdminStatsSnapshot,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): Promise<void> {
  const b = s.billing;
  const paid = b.activePaid;
  const content = [
    `관리자 통계 (${s.date})`,
    `가입 ${s.signups.total} (Google ${s.signups.google} · Apple ${s.signups.apple}) · 전체 사용자 ${s.users.total}`,
    `활성 1일 ${s.active.d1} · 7일 ${s.active.d7} · 30일 ${s.active.d30}`,
    `D-7 재방문 ${s.returning.returned}/${s.returning.cohortSize}`,
    `새 체험 ${total(b.trialStarted)} · 체험 중 ${total(b.trialing)}`,
    `유료 ${total(paid)} (웹 ${paid.paddle} · Apple ${paid.apple} · Google ${paid.google}) · 해지 예정 ${b.cancelScheduled}`,
    `할 일 생성 ${s.todos.created}`,
  ].join("\n");
  await postWebhook(webhookUrl, content, fetchFn);
}
