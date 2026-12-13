import { describe, it, expect } from "@jest/globals";
import fs from "fs";
import path from "path";
import { REMINDER_CHANNEL_ID } from "../push/notificationChannel";
import { colors } from "../../theme/colors";

// 백그라운드 알림은 OS가 app.json 설정(네이티브 메타데이터)으로 띄운다. 코드 채널 id와 어긋나면 "기타" 채널로 간다.
describe("expo-notifications 플러그인 설정", () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../app.json"), "utf8")) as {
    expo: { plugins: unknown[] };
  };
  const entry = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === "expo-notifications") as
    | [string, { icon?: string; color?: string; defaultChannel?: string }]
    | undefined;

  it("app.json expo-notifications 기본 채널이 코드 채널 id와 같고 아이콘 파일이 있다", () => {
    expect(entry).toBeDefined();
    const options = entry![1];
    expect(options.defaultChannel).toBe(REMINDER_CHANNEL_ID);
    expect(options.color).toBe(colors.brand.strong);
    expect(fs.existsSync(path.join(__dirname, "../../..", options.icon ?? "__missing__"))).toBe(true);
  });
});
