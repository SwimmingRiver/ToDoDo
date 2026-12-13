import { describe, it, expect, jest } from "@jest/globals";

// 안드로이드 빌드 설정이 서로 맞는지 확인한다 — 어긋나면 빌드는 되지만 기기에서 Firebase 초기화나
// 구글 로그인이 실패한다(설계: docs/superpowers/specs/2026-12-12-android-build-google-login-design.md).
type GoogleServices = {
  project_info: { project_id: string };
  client: {
    client_info: { android_client_info: { package_name: string } };
    oauth_client: { client_type: number; android_info?: { certificate_hash: string } }[];
  }[];
};

const appJson = jest.requireActual<{ expo: { android: { package: string; googleServicesFile?: string } } }>(
  "../../app.json",
);
const easJson = jest.requireActual<{ build: { development: { developmentClient?: boolean } } }>(
  "../../eas.json",
);
const services = jest.requireActual<GoogleServices>("../../google-services.json");

// EAS가 만든 개발 빌드 서명 키의 SHA-1(소문자·콜론 제거). 이 키로 서명한 빌드만 구글 로그인이 된다.
// Play 앱 서명 키는 Play 계정이 생긴 뒤 따로 등록한다.
const EAS_DEV_SHA1 = "feb9ee54b1b25eb1acc51dc6b70412a522241960";

describe("안드로이드 설정", () => {
  it("app.json이 google-services.json을 가리킨다", () => {
    expect(appJson.expo.android.googleServicesFile).toBe("./google-services.json");
  });

  it("google-services.json이 이 프로젝트·패키지용이다", () => {
    expect(services.project_info.project_id).toBe("tododo-83576");
    expect(services.client.map((c) => c.client_info.android_client_info.package_name)).toContain(
      appJson.expo.android.package,
    );
  });

  // developmentClient가 켜지면 EAS가 :app:assembleDebug로 빌드해 APK가 나온다(buildType은 무시됨).
  it("개발 빌드는 기기에 바로 설치할 수 있는 APK다", () => {
    expect(easJson.build.development.developmentClient).toBe(true);
  });

  it("EAS 서명 키로 만든 안드로이드 OAuth 클라이언트가 있다", () => {
    const android = services.client.find(
      (c) => c.client_info.android_client_info.package_name === appJson.expo.android.package,
    );
    expect(android?.oauth_client).toContainEqual(
      expect.objectContaining({ client_type: 1, android_info: expect.objectContaining({ certificate_hash: EAS_DEV_SHA1 }) }),
    );
  });
});
