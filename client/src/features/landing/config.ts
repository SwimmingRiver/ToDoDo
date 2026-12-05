import { APPLE_LOGIN_OPENS_AT } from "@/features/auth/config";

/** iOS 앱(ASC Apple ID 6839237131) 한국 App Store 주소. */
export const APP_STORE_URL = "https://apps.apple.com/kr/app/id6839237131";

/**
 * 랜딩에 App Store 링크를 보이기 시작하는 시각(KST).
 * 앱 1.0.0은 약관 4판 시행(= Apple 로그인 공개) 이후 수동 출시라 같은 시각을 쓴다.
 * 출시 전에는 링크가 "이용할 수 없음" 페이지로 가므로, 이 시각 직후 App Store Connect에서 출시해야 한다.
 */
export const APP_STORE_LINK_OPENS_AT = APPLE_LOGIN_OPENS_AT;

export const isAppStoreLinkOpen = (now: Date = new Date()): boolean =>
  now.getTime() >= new Date(APP_STORE_LINK_OPENS_AT).getTime();
