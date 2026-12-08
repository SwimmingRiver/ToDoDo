import type { AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import {
  CardGrid,
  Card,
  CardLabel,
  CardValue,
  CardSub,
  SummaryBasis,
  StaleWarning,
} from "../pages/adminStatsPage.styles";

interface Props {
  latest: AdminStatsSnapshot;
  previous?: AdminStatsSnapshot;
  /** 기대하는 최신 날짜(KST 어제). latest가 이보다 오래됐으면 경고한다. */
  anchor: string;
}

const dayBefore = (date: string): string => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) - 86_400_000)
    .toISOString()
    .slice(0, 10);
};

const StatsSummary = ({ latest, previous, anchor }: Props) => {
  const { paddle, apple, google } = latest.billing.activePaid;
  const trialing = latest.billing.trialing;
  // 직전 '날'이 아니면 증감이 거짓이므로 생략한다.
  const diff =
    previous && previous.date === dayBefore(latest.date)
      ? latest.active.d7 - previous.active.d7
      : null;
  const delta =
    diff === null
      ? null
      : diff > 0
        ? `▲ ${diff}`
        : diff < 0
          ? `▼ ${-diff}`
          : "변동 없음";

  const mmdd = latest.date.slice(5);
  return (
    <>
      <SummaryBasis>{mmdd} 기준</SummaryBasis>
      {latest.date !== anchor && (
        <StaleWarning role="alert">
          최근 스냅샷이 없어요 ({mmdd} 이후)
        </StaleWarning>
      )}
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
          <CardValue>
            {trialing.web + trialing.apple + trialing.google}
          </CardValue>
        </Card>
      </CardGrid>
    </>
  );
};

export default StatsSummary;
