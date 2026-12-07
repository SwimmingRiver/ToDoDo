import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { CardGrid, Card, CardLabel, CardValue, CardSub } from "../pages/adminStatsPage.styles";

interface Props {
  latest: AdminStatsSnapshot;
  previous?: AdminStatsSnapshot;
}

const StatsSummary = ({ latest, previous }: Props) => {
  const { paddle, apple, google } = latest.billing.activePaid;
  const trialing = latest.billing.trialing;
  const diff = previous ? latest.active.d7 - previous.active.d7 : null;
  const delta = diff === null ? null : diff > 0 ? `▲ ${diff}` : diff < 0 ? `▼ ${-diff}` : "변동 없음";

  return (
    <CardGrid>
      <Card role="group" aria-label="7일 활성">
        <CardLabel>7일 활성</CardLabel>
        <CardValue>{latest.active.d7}</CardValue>
        {delta && <CardSub>{delta}</CardSub>}
      </Card>
      <Card role="group" aria-label="신규 가입">
        <CardLabel>신규 가입</CardLabel>
        <CardValue>{latest.signups.total}</CardValue>
        <CardSub>
          G {latest.signups.google} · A {latest.signups.apple}
        </CardSub>
      </Card>
      <Card role="group" aria-label="유료 구독">
        <CardLabel>유료 구독</CardLabel>
        <CardValue>{paddle + apple + google}</CardValue>
        <CardSub>
          웹 {paddle} · 앱 {apple + google}
        </CardSub>
      </Card>
      <Card role="group" aria-label="체험 중">
        <CardLabel>체험 중</CardLabel>
        <CardValue>{trialing.web + trialing.apple + trialing.google}</CardValue>
      </Card>
    </CardGrid>
  );
};

export default StatsSummary;
