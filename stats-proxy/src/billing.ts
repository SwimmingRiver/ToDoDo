import type { AdminStatsSnapshot, KstDayRange } from "@tododo/core/dist/adminStats/index.js";
import { normalizeEntitlement, type EntitlementDoc } from "@tododo/core/dist/entitlement/index.js";
import { fromFirestoreValue, type FirestoreValue } from "./firestoreValue";

interface ListResponse {
  documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
  nextPageToken?: string;
}

/**
 * Firestore REST로 entitlements 컬렉션 전체를 페이지 단위로 읽는다(서비스 계정, 규칙 우회).
 * 문서 이름의 끝 세그먼트가 uid. 문서는 도착하는 대로 onDoc에 넘기고 배열로 쌓지 않는다
 * (무료 플랜 CPU 10ms 제약). 오류 메시지에는 HTTP 상태만 담는다.
 */
export async function scanEntitlements(args: {
  projectId: string;
  getToken: () => Promise<string>;
  onDoc: (uid: string, doc: EntitlementDoc) => void;
  fetchFn?: typeof fetch;
}): Promise<void> {
  const { projectId, getToken, onDoc } = args;
  // 전역 fetch 직접 대입 금지(Illegal invocation) — 감싸서 호출한다.
  const fetchFn: typeof fetch = args.fetchFn ?? ((input, init) => fetch(input, init));
  const token = await getToken();
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/entitlements?pageSize=300`;

  let pageToken: string | undefined;
  do {
    const url = pageToken ? `${base}&pageToken=${encodeURIComponent(pageToken)}` : base;
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`entitlements 조회 실패 (${res.status})`);
    const body = (await res.json()) as ListResponse;
    for (const d of body.documents ?? []) {
      const uid = d.name.slice(d.name.lastIndexOf("/") + 1);
      onDoc(uid, normalizeEntitlement(fromFirestoreValue({ mapValue: { fields: d.fields ?? {} } })));
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
}

type Billing = AdminStatsSnapshot["billing"];

/**
 * 체험·유료 구독 지표. "지금" 유효 여부는 전달받은 nowMs로만 판단한다(시계를 읽지 않음).
 * - apple·google은 Production만 센다(Sandbox 기록은 통째로 무시). manual은 어디에도 안 센다.
 * - trial source는 web으로 센다. 한 사용자가 여러 출처 카운터에 기여할 수 있다.
 * - trialStarted: web(trial source)은 상태와 무관하게 startedAt이 D 안이면 센다(출처 자체가 체험).
 *   apple·google은 체험 중(trialing) 기록의 startedAt이 D 안일 때만 센다. 스토어 기록엔 "체험으로 시작함"
 *   표지가 없어 trialing을 벗어난(해지·전환된) 체험은 유료와 구분되지 않으므로, 그런 체험은 누락된다(알려진 한계).
 * - cancelScheduled: 유효한 유료(active·past_due) 기록 중 해지 예약(autoRenew false 또는 cancelAt)이 있는 사용자 수(사용자당 최대 1).
 * 문서를 쌓지 않고 도착하는 대로 add(uid, doc)로 집계한 뒤 result()로 합계를 꺼낸다.
 */
export function createBillingCounter(
  day: KstDayRange,
  nowMs: number,
  excluded: ReadonlySet<string>,
): { add: (uid: string, doc: EntitlementDoc) => void; result: () => Billing } {
  const stats: Billing = {
    trialStarted: { web: 0, apple: 0, google: 0 },
    trialing: { web: 0, apple: 0, google: 0 },
    activePaid: { paddle: 0, apple: 0, google: 0 },
    cancelScheduled: 0,
  };
  const validUntil = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return !Number.isNaN(t) && t > nowMs;
  };
  const startedInDay = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const t = Date.parse(iso);
    return !Number.isNaN(t) && t >= day.startMs && t < day.endMs;
  };

  const add = (uid: string, doc: EntitlementDoc): void => {
    if (excluded.has(uid)) return;
    const s = doc.sources ?? {};
    let cancelling = false;

    const trialSources = [
      ["web", s.trial],
      ["apple", s.apple?.environment === "Production" ? s.apple : undefined],
      ["google", s.google?.environment === "Production" ? s.google : undefined],
    ] as const;
    for (const [key, r] of trialSources) {
      if (!r) continue;
      // web은 출처가 곧 체험이라 상태와 무관하게 센다. 스토어는 trialing일 때만 알 수 있다.
      if ((key === "web" || r.status === "trialing") && startedInDay(r.startedAt)) {
        stats.trialStarted[key] += 1;
      }
      if (r.status === "trialing" && validUntil(r.premiumUntil)) stats.trialing[key] += 1;
    }

    const paidSources = [
      ["paddle", s.paddle],
      ["apple", s.apple?.environment === "Production" ? s.apple : undefined],
      ["google", s.google?.environment === "Production" ? s.google : undefined],
    ] as const;
    for (const [key, r] of paidSources) {
      if (!r || (r.status !== "active" && r.status !== "past_due") || !validUntil(r.premiumUntil)) continue;
      stats.activePaid[key] += 1;
      if (r.autoRenew === false || r.cancelAt) cancelling = true;
    }
    if (cancelling) stats.cancelScheduled += 1;
  };
  return { add, result: () => stats };
}
