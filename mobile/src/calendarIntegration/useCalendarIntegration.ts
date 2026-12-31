import { useQuery, useQueryClient } from "@tanstack/react-query";
import { doc, getDoc, setDoc, writeBatch } from "firebase/firestore";
import * as WebBrowser from "expo-web-browser";
import type { CalendarIntegrationStatus } from "@tododo/core/dist/calendarSync/index.js";
import { db } from "../firebase";
import { useAuthState } from "../auth/useAuthState";
import { useIsPremium } from "../premium";
import { confirmCalendarConnection, disconnectCalendar, getOAuthStartUrl } from "./calendarProxyApi";
import { reportError } from "../shared/lib/sentry";

/** Worker 콜백이 302로 돌려보내는 앱 딥링크(app.json scheme "tododo"). */
export const CALENDAR_REDIRECT_URL = "tododo://calendar";

const getIntegrationDocRef = (uid: string) => doc(db, "calendarIntegrations", uid);

export const useCalendarIntegrationStatus = () => {
  const { user } = useAuthState();
  const uid = user?.uid;
  const { isPremium } = useIsPremium();
  return useQuery({
    queryKey: ["calendarIntegration", uid],
    queryFn: async (): Promise<CalendarIntegrationStatus> => {
      if (!uid) throw new Error("Not authenticated");
      const snap = await getDoc(getIntegrationDocRef(uid));
      if (!snap.exists()) return { connected: false, status: "active" };
      const data = snap.data() as Partial<CalendarIntegrationStatus>;
      return { connected: !!data.connected, status: data.status ?? "active" };
    },
    enabled: !!uid && isPremium,
  });
};

export type ConnectCalendarResult = "connected" | "cancelled" | "error" | "saveFailed";

/** 딥링크 쿼리를 직접 읽는다 — RN의 URL 폴리필은 searchParams가 미구현이다.
 *  찾는 키가 고정된 ASCII라 디코딩하지 않는다(깨진 % 시퀀스로 throw할 여지를 없앤다).
 *  어떤 입력에도 throw하지 않고, 알아볼 수 없으면 빈 집합 → 호출부에서 "error". */
const readCallbackParams = (url: string): { flags: Set<string>; confirmCode: string | null } => {
  const query = url.split("?")[1]?.split("#")[0] ?? "";
  const flags = new Set<string>();
  let confirmCode: string | null = null;
  for (const pair of query.split("&")) {
    const [key, value] = pair.split("=");
    if (key && value === "1") flags.add(key);
    // 확인 코드는 Worker가 만든 UUID라 디코딩 없이 그대로 쓴다. 다른 문자가 섞이면 무시(→ error).
    if (key === "calendarConfirm" && value && /^[0-9a-f-]{1,64}$/i.test(value)) confirmCode = value;
  }
  return { flags, confirmCode };
};

export const useConnectCalendar = () => {
  const { user } = useAuthState();
  const queryClient = useQueryClient();
  return {
    connect: async (): Promise<ConnectCalendarResult> => {
      const uid = user?.uid;
      if (!uid) return "error";
      let result: WebBrowser.WebBrowserAuthSessionResult;
      try {
        const authUrl = await getOAuthStartUrl();
        result = await WebBrowser.openAuthSessionAsync(authUrl, CALENDAR_REDIRECT_URL);
      } catch (error) {
        console.warn("[calendar] 연결 시작 실패", error);
        return "error";
      }
      // 사용자가 닫은 경우만 취소로 본다. Android의 locked/opened 등 다른 비성공 결과는
      // 실패를 숨기지 않도록 error로 돌린다.
      if (result.type === "cancel" || result.type === "dismiss") return "cancelled";
      if (result.type !== "success") return "error";
      const { flags, confirmCode } = readCallbackParams(result.url);
      if (flags.has("calendarCancelled")) return "cancelled";
      if (confirmCode) {
        // 토큰은 Worker가 이 확인을 받아야 저장한다(F-1). 확인 전에 연동 문서를 쓰면 토큰 없이
        // "연동됨"으로 보인다. 앱이 직접 연 인증 세션으로 돌아온 경우라 mismatch는 정상
        // 흐름에서 나오지 않는다 — 나오면 다른 오류와 같이 다시 시도를 안내한다.
        try {
          const confirmed = await confirmCalendarConnection(confirmCode);
          if (confirmed !== "confirmed") return "error";
        } catch (error) {
          reportError(error, "calendar");
          return "error";
        }
      } else if (!flags.has("calendarConnected")) {
        return "error";
      }

      // 토큰은 Worker가 이미 저장했다. 연동 문서 쓰기가 실패하면 상태가 미연동으로 보이므로
      // 호출부가 "다시 시도"를 안내할 수 있게 별도 결과로 구분한다.
      try {
        await setDoc(
          getIntegrationDocRef(uid),
          { connected: true, connectedAt: new Date().toISOString(), status: "active" },
          { merge: true },
        );
      } catch (error) {
        // 웹과 같이 보고한다 — 토큰은 저장됐는데 상태만 미연동으로 보이는 불일치라 원인 파악이 필요하다.
        reportError(error, "calendar");
        return "saveFailed";
      }
      await queryClient.invalidateQueries({ queryKey: ["calendarIntegration", uid] });
      return "connected";
    },
  };
};

export interface DisconnectTodoRef {
  id: string;
  googleEventId: string;
}

export const useDisconnectCalendar = () => {
  const { user } = useAuthState();
  const queryClient = useQueryClient();
  return {
    /** 반환하는 allDeleted가 false면 일부 이벤트가 구글 캘린더에 여전히 남아있을 수 있다는
     *  뜻이다 — 호출부는 이 경우 "연동 해제 완료"라고 단정하지 말고 사용자에게 알려야 한다. */
    disconnect: async (
      todosWithEvent: DisconnectTodoRef[],
      // Todo 문서는 이미 없는데 스냅샷에만 남은 이벤트 — 구글에서는 지워야 하지만
      // Firestore 정리 대상엔 넣지 않는다(문서가 없어 batch.update가 실패한다).
      orphanGoogleEventIds: string[] = [],
      /** 묶음이 끝날 때마다 지금까지 처리한 이벤트 수를 받는다(진행 표시용). */
      onProgress?: (processed: number) => void,
    ): Promise<{ allDeleted: boolean }> => {
      const uid = user?.uid;
      if (!uid) throw new Error("Not authenticated");
      const googleEventIds = [...todosWithEvent.map((t) => t.googleEventId), ...orphanGoogleEventIds];
      // 묶음 연동 해제 도중 실패(DisconnectPartialError 포함)하면 여기서 그대로 던진다 — 토큰이
      // 아직 남아 있으니 연동 해제 상태로 바꾸지 않고, 앞 묶음에서 이미 지워진 이벤트의
      // googleEventId도 일부러 남긴다. 연동이 유지된 채 id를 지우면 동기화 훅이 그 할 일 전부를
      // 미동기화(!googleEventId)로 보고 바로 POST→409→tombstone 되살리기로 삭제를 되돌린다.
      // id를 남기면 수정하지 않은 할 일의 이벤트는 지워진 채로 있고, 사용자가 수정한 할 일만
      // upsert PATCH(Worker toGoogleEventBody가 항상 status:"confirmed"를 실음)로 그 tombstone이
      // 되살아난다. 재시도한 연동 해제가 남은 이벤트를 다시 지운다(이미 지워진 404/410은 성공).
      const { deletedGoogleEventIds } = await disconnectCalendar(googleEventIds, onProgress);

      // 실제로 삭제 확인된 것만 Firestore에서 googleEventId를 지운다 — 실패한(구글에 여전히
      // 남아있는) 이벤트의 id까지 지우면 다음 연동부터는 그 이벤트를 추적할 방법이 없어진다.
      const deletedSet = new Set(deletedGoogleEventIds);
      const toClear = todosWithEvent.filter((t) => deletedSet.has(t.googleEventId));
      if (toClear.length > 0) {
        const batch = writeBatch(db);
        toClear.forEach((t) => batch.update(doc(db, "todos", t.id), { googleEventId: null }));
        await batch.commit();
      }

      await setDoc(getIntegrationDocRef(uid), { connected: false, status: "active" }, { merge: true });
      // 연동 상태가 disconnected로 확정된 뒤에 todos를 무효화한다 — 순서가 뒤집히면 동기화 훅이
      // 캐시된 connected:true를 보고, googleEventId가 비워진 Todo 전부를 upsert하러 나가
      // Worker 409(토큰 이미 삭제)를 맞는다.
      await queryClient.invalidateQueries({ queryKey: ["calendarIntegration", uid] });
      if (toClear.length > 0) queryClient.invalidateQueries({ queryKey: ["todos", uid] });
      // enabled가 connected 기준이라 무효화만으로는 재조회가 안 일어나 캐시가 그대로 남는다 —
      // 이미 지워졌을 수도 있는 옛 구글 이벤트가 "유령"처럼 계속 보이지 않게 캐시 자체를 지운다.
      queryClient.removeQueries({ queryKey: ["googleCalendarEvents"] });

      return { allDeleted: deletedGoogleEventIds.length === googleEventIds.length };
    },
  };
};
