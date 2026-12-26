import type { Env } from "../env";
import { verifyFirebaseIdToken } from "@tododo/worker-auth";
import { getTokenRecord, deleteTokenRecord } from "../tokenStore";
import { refreshAccessToken } from "../googleOAuth";

interface GoogleEventItem {
  id: string;
  summary?: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
}

// 구글은 한 쪽에 기본 250개, 최대 2,500개까지만 준다. 최대로 받고, 더 있으면 이어 받는다.
const EVENTS_PAGE_SIZE = 2500;
// 무료 플랜은 요청당 서브리퀘스트가 50개다. 정상 사용으로는 닿지 않는 안전장치다.
const MAX_EVENT_PAGES = 10;

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const handleGetEvents = async (request: Request, env: Env): Promise<Response> => {
  const authHeader = request.headers.get("Authorization") ?? "";
  const idToken = authHeader.replace(/^Bearer\s+/i, "");

  let uid: string;
  let premium: boolean;
  try {
    ({ uid, premium } = await verifyFirebaseIdToken(idToken, env.FIREBASE_PROJECT_ID));
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!premium) {
    return jsonResponse({ error: "PREMIUM_REQUIRED" }, 403);
  }

  const tokenRecord = await getTokenRecord(env.CALENDAR_TOKENS, uid);
  if (!tokenRecord) {
    return jsonResponse({ events: [] });
  }

  let accessToken: string;
  try {
    const refreshed = await refreshAccessToken(
      tokenRecord.refreshToken,
      env.GOOGLE_CLIENT_ID,
      env.GOOGLE_CLIENT_SECRET,
    );
    accessToken = refreshed.access_token;
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_grant") {
      await deleteTokenRecord(env.CALENDAR_TOKENS, uid);
      return jsonResponse({ error: "revoked" }, 401);
    }
    return jsonResponse({ error: "google_api_error" }, 502);
  }

  const requestUrl = new URL(request.url);
  const timeMin = requestUrl.searchParams.get("timeMin") ?? new Date().toISOString();
  const timeMax =
    requestUrl.searchParams.get("timeMax") ??
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  const eventsUrl = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  eventsUrl.searchParams.set("timeMin", timeMin);
  eventsUrl.searchParams.set("timeMax", timeMax);
  eventsUrl.searchParams.set("singleEvents", "true");
  eventsUrl.searchParams.set("maxResults", String(EVENTS_PAGE_SIZE));
  // 화면에 쓰는 필드만 받는다 — 설명·참석자까지 받으면 큰 쪽을 파싱하느라 Worker CPU 한도를 넘길 수 있다.
  eventsUrl.searchParams.set("fields", "nextPageToken,items(id,summary,start,end)");

  // 중간 쪽이 실패하면 받은 것만 주지 않고 전체를 실패로 돌린다 — 일부가 빠진 달력을
  // 온전한 것처럼 보여 주지 않고, 클라이언트가 다시 시도하게 한다.
  const items: GoogleEventItem[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;
  do {
    if (pageToken) eventsUrl.searchParams.set("pageToken", pageToken);
    const res = await fetch(eventsUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return jsonResponse({ error: "google_api_error" }, 502);
    }
    const data = (await res.json()) as { items?: GoogleEventItem[]; nextPageToken?: string };
    items.push(...(data.items ?? []));
    pageToken = data.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < MAX_EVENT_PAGES);
  if (pageToken) {
    console.warn(`구글 일정이 ${MAX_EVENT_PAGES}쪽을 넘어 나머지를 생략함`);
  }

  const events = items.map((item) => ({
    id: item.id,
    title: item.summary ?? "(제목 없음)",
    start: item.start.date ?? item.start.dateTime ?? "",
    end: item.end.date ?? item.end.dateTime ?? "",
  }));

  return jsonResponse({ events });
};
