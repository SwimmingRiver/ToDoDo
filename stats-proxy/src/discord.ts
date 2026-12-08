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
  const res = await fetchFn(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `관리자 통계 스냅샷 실패 (${date})\n단계: ${step}\n원인: ${detail}`,
      // 멘션 파싱 차단
      allowed_mentions: { parse: [] },
    }),
  });
  if (!res.ok) throw new Error(`Discord 알림 실패 (${res.status})`);
}
