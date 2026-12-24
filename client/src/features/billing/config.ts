import { BarChart3, CalendarDays, Goal, type LucideIcon } from "lucide-react";

/**
 * 진입점(잠금 안내 CTA·프로필 메뉴) 노출 여부. 운영 빌드에서는 실결제 전환 전까지 끈다.
 * 꺼져 있어도 /premium 라우트는 열려 있다 — 허용 목록 계정이 운영에서 샌드박스 결제를 확인하는 길.
 */
export const BILLING_ENABLED = import.meta.env.VITE_BILLING_ENABLED === "true";
export const BILLING_PROXY_URL = (import.meta.env.VITE_BILLING_PROXY_URL as string | undefined) ?? "";
export const PADDLE_CLIENT_TOKEN = (import.meta.env.VITE_PADDLE_CLIENT_TOKEN as string | undefined) ?? "";
export const PADDLE_ENV: "sandbox" | "production" =
  import.meta.env.VITE_PADDLE_ENV === "production" ? "production" : "sandbox";
/** 표시용. 실제 청구 금액은 billing-proxy의 PADDLE_PRICE_ID가 정한다 — Paddle 가격을 바꾸면 함께 바꾼다. */
export const PREMIUM_MONTHLY_PRICE_LABEL = "월 4,900원";

/**
 * 잠금 안내(AI 플랜·캘린더 연동·통계) 끝에 붙이는 체험 안내. 기능을 눌러 본 순간이 관심이 가장 높을 때라
 * 무료 체험을 알린다. 잠금 화면은 체험을 이미 썼는지 모르므로 "처음이라면"으로 조건을 밝히고,
 * 결제가 꺼진 빌드(체험·결제 진입점 없음)에서는 붙이지 않는다.
 */
export const PREMIUM_TRIAL_HINT = BILLING_ENABLED ? " 처음이라면 7일 동안 무료로 써 볼 수 있어요." : "";

/** 표시용 AI 플랜 하루 생성 한도. 실제 한도는 ai-proxy/wrangler.toml의 DAILY_LIMIT가 정한다 — 바꾸면 함께 바꾼다(테스트가 어긋남을 잡는다). */
export const AI_PLAN_DAILY_LIMIT = 20;

/**
 * 프리미엄 혜택. 랜딩 요금제 섹션과 /premium이 같은 목록을 보여준다.
 * 캘린더 설명은 Google OAuth 검증 요건(홈페이지에 캘린더 데이터를 쓰는 목적 표시)도 겸하므로 읽기·쓰기를 모두 적는다.
 * 결제 전에 조건(하루 한도, 캘린더는 한 방향)을 적어 두어 결제 후 "생각과 다르다"는 실망을 막는다.
 */
export const PREMIUM_BENEFITS: readonly { icon: LucideIcon; title: string; description: string }[] = [
  { icon: Goal, title: "AI 할 일 플랜", description: `목표를 적으면 실행 단계와 날짜를 나눠 제안해요 (하루 ${AI_PLAN_DAILY_LIMIT}회)` },
  { icon: CalendarDays, title: "구글 캘린더 연동", description: "할 일을 구글 캘린더로 보내고, 구글 일정도 ToDoDo 캘린더에서 함께 봐요. 구글에서 고친 할 일은 ToDoDo에 반영되지 않아요" },
  { icon: BarChart3, title: "완료 통계", description: "완료율·연속 달성일·우선순위 분포를 확인해요" },
];
