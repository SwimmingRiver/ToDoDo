export interface Env {
  FIREBASE_PROJECT_ID: string;
  /** 서비스 계정 JSON 문자열(wrangler secret). */
  GOOGLE_SERVICE_ACCOUNT: string;
  /** Discord 웹훅 URL(wrangler secret). 실패 알림 전용. */
  DISCORD_WEBHOOK_URL: string;
  /** 지표에서 제외할 uid 목록, 쉼표 구분(wrangler secret). */
  EXCLUDED_UIDS: string;
}
