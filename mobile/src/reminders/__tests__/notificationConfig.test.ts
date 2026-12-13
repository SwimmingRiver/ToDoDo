import { describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { REMINDER_CHANNEL_ID } from "../push/notificationChannel";
import { colors } from "../../theme/colors";

// 백그라운드 알림은 OS가 네이티브 메타데이터로 띄운다. 코드 채널 id와 어긋나면 "기타" 채널로 간다.
// 기본 채널은 RNFirebase가 firebase.json으로 매니페스트에 넣는다 — expo-notifications defaultChannel로 넣으면
// RNFirebase 매니페스트의 같은 meta-data와 값이 달라 매니페스트 병합이 실패한다.
const mobileRoot = path.join(__dirname, "../../..");
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(mobileRoot, file), "utf8")) as T;

describe("안드로이드 알림 네이티브 설정", () => {
  const appJson = readJson<{ expo: { plugins: unknown[] } }>("app.json");
  const entry = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-notifications") as
    | [string, { icon?: string; color?: string; defaultChannel?: string }]
    | undefined;

  it("expo-notifications는 아이콘·색만 정하고 기본 채널은 정하지 않는다", () => {
    expect(entry).toBeDefined();
    const options = entry![1];
    expect(options.defaultChannel).toBeUndefined();
    expect(options.color).toBe(colors.brand.strong);
    expect(fs.existsSync(path.join(mobileRoot, options.icon ?? "__missing__"))).toBe(true);
  });

  it("firebase.json의 RNFirebase 기본 채널이 코드 채널 id와 같다", () => {
    const firebaseJson = readJson<{ "react-native"?: Record<string, unknown> }>("firebase.json");
    expect(firebaseJson["react-native"]?.messaging_android_notification_channel_id).toBe(REMINDER_CHANNEL_ID);
  });
});
