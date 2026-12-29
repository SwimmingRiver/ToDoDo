import {
  CalendarRevokedError,
  CalendarNotConnectedError,
  parseOAuthStartResponse,
  parseSyncResponse,
  parseEventsResponse,
  parseDisconnectResponse,
  disconnectInChunks,
  type SyncTodoPayload,
  type SyncTodoResult,
  type GoogleCalendarEvent,
  type DisconnectResult,
} from "@tododo/core/dist/calendarSync/index.js";
import { authorizedFetch as authorizedFetchTo } from "@/shared/lib/authorizedFetch";

const CALENDAR_PROXY_URL = import.meta.env.VITE_CALENDAR_PROXY_URL as string;

const authorizedFetch = (path: string, init: RequestInit = {}): Promise<Response> =>
  authorizedFetchTo(CALENDAR_PROXY_URL, path, init);

export { CalendarRevokedError, CalendarNotConnectedError };
export type { SyncTodoPayload, SyncTodoResult, GoogleCalendarEvent, DisconnectResult };

/** confirm=1: Worker가 콜백에서 토큰을 바로 저장하지 않고 /calendar?calendarConfirm=<코드>로
 *  돌려보낸다. 로그인한 이 화면이 confirmCalendarConnection으로 본인임을 확인해야 저장된다
 *  — 다른 사람이 만든 동의 링크를 승인해 내 캘린더가 남의 계정에 붙는 것을 막는다(F-1). */
export const getOAuthStartUrl = async (): Promise<string> =>
  parseOAuthStartResponse(await authorizedFetch("/oauth/start?confirm=1"));

/** confirmed: 저장됨 / mismatch: 다른 계정이 시작한 연동이라 저장 안 함 / expired: 코드 만료·재사용. */
export type CalendarConfirmResult = "confirmed" | "mismatch" | "expired";

export const confirmCalendarConnection = async (code: string): Promise<CalendarConfirmResult> => {
  const res = await authorizedFetch("/oauth/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (res.ok) return "confirmed";
  if (res.status === 410) return "expired";
  if (res.status === 403) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    if (body?.error === "CONFIRM_MISMATCH") return "mismatch";
  }
  throw new Error(`연동 확인 실패: ${res.status}`);
};

export const syncTodosToCalendar = async (
  todos: SyncTodoPayload[],
): Promise<SyncTodoResult[]> =>
  parseSyncResponse(
    await authorizedFetch("/sync-todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ todos }),
    }),
  );

export interface GoogleCalendarEventsRange {
  /** ISO 타임스탬프. 구글 API와 같이 timeMax는 배타적(exclusive)이다. */
  timeMin: string;
  timeMax: string;
}

export const getGoogleCalendarEvents = async (
  range: GoogleCalendarEventsRange,
): Promise<GoogleCalendarEvent[]> => {
  const params = new URLSearchParams({ timeMin: range.timeMin, timeMax: range.timeMax });
  return parseEventsResponse(await authorizedFetch(`/events?${params.toString()}`));
};

/** 연동 해제. Worker(무료 플랜)는 요청당 서브리퀘스트가 50개라 이벤트를 10개씩 나눠 순서대로
 *  보낸다 — 마지막 요청 전까지는 keepToken:true로 토큰을 남기고, 마지막 요청에서만 토큰을
 *  지운다. 중간 요청이 실패하면 throw(토큰이 남아 있어 다시 시도할 수 있다). 연동 해제
 *  훅과 탈퇴(deleteAccount) 모두 이 함수를 쓴다. */
export const disconnectCalendar = async (googleEventIds: string[]): Promise<DisconnectResult> =>
  disconnectInChunks(googleEventIds, async (chunk, keepToken) =>
    parseDisconnectResponse(
      await authorizedFetch("/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(keepToken ? { googleEventIds: chunk, keepToken: true } : { googleEventIds: chunk }),
      }),
    ),
  );
