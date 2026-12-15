import { Sun, CalendarDays, Bell, Goal } from "lucide-react";
import { VisuallyHidden } from "@/shared";
import FeatureCard from "./featureCard";
import { Grid } from "./featureGrid.styles";

const LOGIN_REQUIRED_BADGE = "로그인 후 이용 가능";

const FEATURES = [
  {
    icon: Sun,
    title: "오늘",
    description: "오늘 할 일만 모아보고, 체크 한 번으로 완료",
  },
  {
    icon: CalendarDays,
    title: "캘린더",
    description: "마감일과 반복 일정을 한눈에 확인",
    badgeLabel: LOGIN_REQUIRED_BADGE,
  },
  {
    icon: Bell,
    title: "마감 알림",
    description: "마감 전에 푸시 알림으로 알려줘요",
    badgeLabel: LOGIN_REQUIRED_BADGE,
  },
  {
    // 무료 기능 다음에 둔다. 유료라는 걸 배지로 먼저 밝혀 "다 무료인 줄 알았다"는 오해를 막는다.
    icon: Goal,
    title: "AI 할 일 플랜",
    description: "목표를 적으면 실행 단계와 날짜를 나눠 제안해요",
    badgeLabel: "프리미엄",
  },
] as const;

/**
 * Today는 게스트 모드에서도 체험 가능하지만, 캘린더·알림은 로그인 후에만 이용 가능하므로
 * 배지로 기대치를 명확히 한다.
 */
const FeatureGrid = () => {
  return (
    /* 화면 제목은 두지 않지만 제목 순서(h1 → h2 → h3)는 지킨다 — 화면낭독기 제목 탐색용 */
    <Grid as="section" aria-labelledby="features-heading">
      <VisuallyHidden as="h2" id="features-heading">
        주요 기능
      </VisuallyHidden>
      {FEATURES.map((feature) => (
        <FeatureCard
          key={feature.title}
          icon={feature.icon}
          title={feature.title}
          description={feature.description}
          badgeLabel={"badgeLabel" in feature ? feature.badgeLabel : undefined}
        />
      ))}
    </Grid>
  );
};

export default FeatureGrid;
