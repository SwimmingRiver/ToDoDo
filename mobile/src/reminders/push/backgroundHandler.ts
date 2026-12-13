import { Platform } from "react-native";
import { getMessaging, setBackgroundMessageHandler } from "@react-native-firebase/messaging";

/**
 * 안드로이드는 앱이 백그라운드·종료 상태일 때 FCM 메시지마다 헤드리스 JS를 깨운다. 핸들러가 없으면 매번
 * "No background message handler" 경고가 난다. 알림 표시는 FCM SDK가 하고, 기록은 앱이 열릴 때 다시
 * 불러오므로 여기서 할 일은 없다. React 바깥, 앱 등록 전에 불러야 한다(index.ts).
 * 이 시점은 Sentry 초기화 전이라, Firebase 설정 오류로 던지면 첫 화면 전에 앱이 죽는다 — 경고만 남긴다.
 */
export const registerBackgroundMessageHandler = (): void => {
  if (Platform.OS !== "android") return;
  try {
    setBackgroundMessageHandler(getMessaging(), async () => {});
  } catch (error) {
    console.warn("백그라운드 메시지 핸들러 등록 실패:", error);
  }
};
