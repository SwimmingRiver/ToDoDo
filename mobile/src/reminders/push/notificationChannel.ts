import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

/** 서버(reminder-proxy fcm.ts)의 android.notification.channel_id, app.json expo-notifications defaultChannel과 같아야 한다. */
export const REMINDER_CHANNEL_ID = "reminders";

/**
 * 안드로이드 알림 채널(설정에 "마감 알림"으로 보인다). 안드로이드 13은 채널이 있어야 권한 창이 뜨고,
 * 12 이하는 설치 시 허용이라 권한을 묻지 않으므로 등록 전에도 만든다. 이미 있으면 덮어쓴다(멱등).
 */
export const ensureReminderChannel = async (): Promise<void> => {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: "마감 알림",
    importance: Notifications.AndroidImportance.HIGH,
  });
};
