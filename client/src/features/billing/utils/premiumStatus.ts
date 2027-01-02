import { formatMonthDay } from "@/shared/utils/formatToday";
import type { PremiumView } from "./premiumView";

export interface PremiumStatus {
  text: string;
  /** 사용자가 결제 수단을 확인해야 하는 상태 */
  needsAttention: boolean;
}

const PAYMENT_ISSUE: PremiumStatus = { text: "결제 확인 필요", needsAttention: true };
const status = (text: string): PremiumStatus => ({ text, needsAttention: false });

/**
 * 프로필 메뉴의 "프리미엄" 옆에 붙이는 짧은 상태. 이용 중이 아니면 null.
 * 자동 갱신 중이면 "~까지"라고 쓰지 않는다 — 그날 끝나는 것으로 읽힌다.
 */
export const getPremiumStatus = (view: PremiumView): PremiumStatus | null => {
  switch (view.kind) {
    case "offer":
      return null;
    case "trialing":
      return status(`체험 ${view.daysLeft}일 남음`);
    case "active":
      return status(view.nextBillingAt ? `다음 결제일 ${formatMonthDay(view.nextBillingAt)}` : "이용 중");
    case "canceling":
      return status(`${formatMonthDay(view.until)}까지 이용`);
    case "store":
      if (view.pastDue) return PAYMENT_ISSUE;
      return status(view.canceling ? `${formatMonthDay(view.until)}까지 이용` : "이용 중");
    case "pastDue":
      return PAYMENT_ISSUE;
  }
};
