import type { AdminStatsSnapshot, KstDayRange } from "@tododo/core/dist/adminStats/index.js";

export interface UserStats {
  signups: AdminStatsSnapshot["signups"];
  active: AdminStatsSnapshot["active"];
  returning: AdminStatsSnapshot["returning"];
  users: AdminStatsSnapshot["users"];
}

interface BatchGetUser {
  localId: string;
  createdAt?: string;
  lastLoginAt?: string;
  lastRefreshAt?: string;
  providerUserInfo?: Array<{ providerId: string }>;
}

interface BatchGetResponse {
  users?: BatchGetUser[];
  nextPageToken?: string;
}

const DAY_MS = 86_400_000;

/** 쉼표 구분 uid 문자열 → Set. 공백·빈 값은 버린다. */
export const parseExcludedUids = (raw: string | undefined): Set<string> =>
  new Set(
    (raw ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

/** 마지막 활동 시각(ms). lastRefreshAt(ISO) 우선, 없으면 lastLoginAt(ms 문자열). 없으면 null. */
const lastActivityMs = (u: BatchGetUser): number | null => {
  if (u.lastRefreshAt) {
    const t = Date.parse(u.lastRefreshAt);
    if (!Number.isNaN(t)) return t;
  }
  if (u.lastLoginAt) {
    const t = Number(u.lastLoginAt);
    if (!Number.isNaN(t)) return t;
  }
  return null;
};

/**
 * Identity Toolkit accounts:batchGet을 페이지 단위로 읽어 가입·활성·재방문 지표를 센다.
 * CPU 한도(10ms)를 아끼려고 사용자 배열을 쌓지 않고 페이지를 받는 즉시 카운터에 더한다.
 * 활성 윈도우는 하한만 둔다(d1 ≤ d7 ≤ d30 보장): 실행 직전 활동도 모두 포함된다.
 */
export async function fetchUserStats(args: {
  projectId: string;
  getToken: () => Promise<string>;
  day: KstDayRange;
  excluded: ReadonlySet<string>;
  fetchFn?: typeof fetch;
}): Promise<UserStats> {
  const { projectId, getToken, day, excluded } = args;
  // 전역 fetch 직접 대입 금지(Illegal invocation) — 감싸서 호출한다.
  const fetchFn: typeof fetch = args.fetchFn ?? ((input, init) => fetch(input, init));
  const token = await getToken();

  const d7Start = day.endMs - 7 * DAY_MS;
  const d30Start = day.endMs - 30 * DAY_MS;
  // 재방문 코호트: D−7(KST 하루)에 가입한 사용자.
  const cohortStart = day.startMs - 7 * DAY_MS;
  const cohortEnd = day.endMs - 7 * DAY_MS;

  const stats: UserStats = {
    signups: { total: 0, google: 0, apple: 0 },
    active: { d1: 0, d7: 0, d30: 0 },
    returning: { cohortSize: 0, returned: 0 },
    users: { total: 0 },
  };

  let pageToken: string | undefined;
  do {
    let url = `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet?maxResults=1000`;
    if (pageToken) url += `&nextPageToken=${encodeURIComponent(pageToken)}`;
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`accounts:batchGet 실패 (${res.status})`);
    const body = (await res.json()) as BatchGetResponse;

    for (const u of body.users ?? []) {
      if (excluded.has(u.localId)) continue;
      stats.users.total += 1;

      const createdMs = u.createdAt ? Number(u.createdAt) : null;
      const activityMs = lastActivityMs(u);

      if (createdMs !== null && createdMs >= day.startMs && createdMs < day.endMs) {
        stats.signups.total += 1;
        const providers = u.providerUserInfo ?? [];
        if (providers.some((p) => p.providerId === "google.com")) stats.signups.google += 1;
        if (providers.some((p) => p.providerId === "apple.com")) stats.signups.apple += 1;
      }

      if (activityMs !== null) {
        if (activityMs >= day.startMs) stats.active.d1 += 1;
        if (activityMs >= d7Start) stats.active.d7 += 1;
        if (activityMs >= d30Start) stats.active.d30 += 1;
      }

      if (createdMs !== null && createdMs >= cohortStart && createdMs < cohortEnd) {
        stats.returning.cohortSize += 1;
        if (activityMs !== null && activityMs >= createdMs + DAY_MS) stats.returning.returned += 1;
      }
    }
    pageToken = body.nextPageToken;
  } while (pageToken);

  return stats;
}
