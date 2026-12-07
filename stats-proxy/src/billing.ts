import type { AdminStatsSnapshot, KstDayRange } from "@tododo/core/dist/adminStats/index.js";
import { normalizeEntitlement, type EntitlementDoc } from "@tododo/core/dist/entitlement/index.js";
import { fromFirestoreValue, type FirestoreValue } from "./firestoreValue";

interface ListResponse {
  documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
  nextPageToken?: string;
}

/**
 * Firestore REST로 entitlements 컬렉션 전체를 페이지 단위로 읽는다(서비스 계정, 규칙 우회).
 * 문서 이름의 끝 세그먼트가 uid. 오류 메시지에는 HTTP 상태만 담는다.
 */
export async function listEntitlements(args: {
  projectId: string;
  getToken: () => Promise<string>;
  fetchFn?: typeof fetch;
}): Promise<{ uid: string; doc: EntitlementDoc }[]> {
  const { projectId, getToken } = args;
  // 전역 fetch 직접 대입 금지(Illegal invocation) — 감싸서 호출한다.
  const fetchFn: typeof fetch = args.fetchFn ?? ((input, init) => fetch(input, init));
  const token = await getToken();
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/entitlements?pageSize=300`;

  const out: { uid: string; doc: EntitlementDoc }[] = [];
  let pageToken: string | undefined;
  do {
    const url = pageToken ? `${base}&pageToken=${encodeURIComponent(pageToken)}` : base;
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`entitlements 조회 실패 (${res.status})`);
    const body = (await res.json()) as ListResponse;
    for (const d of body.documents ?? []) {
      const uid = d.name.slice(d.name.lastIndexOf("/") + 1);
      out.push({ uid, doc: normalizeEntitlement(fromFirestoreValue({ mapValue: { fields: d.fields ?? {} } })) });
    }
    pageToken = body.nextPageToken;
  } while (pageToken);
  return out;
}

type Billing = AdminStatsSnapshot["billing"];

/**
 * 체험·유료 구독 지표. "지금" 유효 여부는 전달받은 nowMs로만 판단한다(시계를 읽지 않음).
 * - apple·google은 Production만 센다(Sandbox 기록은 통째로 무시). manual은 어디에도 안 센다.
 * - trial source는 web으로 센다. 한 사용자가 여러 출처 카운터에 기여할 수 있다.
 * - trialStarted: 체험 중(trialing) 기록의 startedAt이 D 안.
 * - cancelScheduled: 유효한 유료(active·past_due) 기록 중 해지 예약(autoRenew false 또는 cancelAt)이 있는 사용자 수(사용자당 최대 1).
 */
export function computeBillingStats(
  docs: { uid: string; doc: EntitlementDoc }[],
  day: KstDayRange,
  nowMs: number,
  excluded: ReadonlySet<string>,
): Billing {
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

  for (const { uid, doc } of docs) {
    if (excluded.has(uid)) continue;
    const s = doc.sources ?? {};
    let cancelling = false;

    const trialSources = [
      ["web", s.trial],
      ["apple", s.apple?.environment === "Production" ? s.apple : undefined],
      ["google", s.google?.environment === "Production" ? s.google : undefined],
    ] as const;
    for (const [key, r] of trialSources) {
      if (!r || r.status !== "trialing") continue;
      if (startedInDay(r.startedAt)) stats.trialStarted[key] += 1;
      if (validUntil(r.premiumUntil)) stats.trialing[key] += 1;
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
  }
  return stats;
}
