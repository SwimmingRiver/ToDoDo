export interface Env {
  CALENDAR_TOKENS: KVNamespace;
  FIREBASE_PROJECT_ID: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  CLIENT_APP_URL: string;
  // 안드로이드 Apple 해지(/apple/revoke). KEY_ID·TEAM_ID·SERVICES_ID는 wrangler.toml vars(공개값),
  // PRIVATE_KEY는 시크릿(Sign in with Apple .p8 내용, wrangler secret put).
  APPLE_SERVICES_ID: string;
  APPLE_TEAM_ID: string;
  APPLE_SIGNIN_KEY_ID: string;
  APPLE_SIGNIN_PRIVATE_KEY: string;
}
