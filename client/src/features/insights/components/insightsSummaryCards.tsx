import type { CompletionRateResult } from "@tododo/core";
import { VisuallyHidden } from "@/shared";
import { Grid, Card, Label, Value, Sub } from "./insightsSummaryCards.styles";

interface InsightsSummaryCardsProps {
  /** "이번 달" 같은 기간 접두사. 카드 제목이 필터를 따라가게 한다. */
  periodLabel: string;
  completionRate: CompletionRateResult;
  dueAdherence: CompletionRateResult;
  recurringVsOneOff: { recurring: CompletionRateResult; oneOff: CompletionRateResult };
}

const toPercent = (rate: number): string => `${Math.round(rate * 100)}%`;

/** 분모가 0이면 비율이 없는 것이지 0%가 아니다 — "—"로 비워 두고 화면낭독기에는 뜻을 읽힌다. */
const RateValue = ({ result }: { result: CompletionRateResult }) =>
  result.total === 0 ? (
    <>
      <span aria-hidden="true">—</span>
      <VisuallyHidden>기록 없음</VisuallyHidden>
    </>
  ) : (
    <>{toPercent(result.rate)}</>
  );

const InsightsSummaryCards = ({ periodLabel, completionRate, dueAdherence, recurringVsOneOff }: InsightsSummaryCardsProps) => {
  const cards = [
    {
      label: `${periodLabel} 완료율`,
      result: completionRate,
      sub: `${completionRate.completed} / ${completionRate.total}`,
    },
    {
      label: `${periodLabel} 기한 준수율`,
      result: dueAdherence,
      sub: `${dueAdherence.completed} / ${dueAdherence.total}`,
    },
    {
      label: `${periodLabel} 반복 할 일 완료율`,
      result: recurringVsOneOff.recurring,
      sub: `${recurringVsOneOff.recurring.completed} / ${recurringVsOneOff.recurring.total}`,
    },
    {
      label: `${periodLabel} 일반 할 일 완료율`,
      result: recurringVsOneOff.oneOff,
      sub: `${recurringVsOneOff.oneOff.completed} / ${recurringVsOneOff.oneOff.total}`,
    },
  ];

  return (
    <Grid>
      {cards.map((card) => (
        <Card key={card.label}>
          <Label>{card.label}</Label>
          <Value>
            <RateValue result={card.result} />
          </Value>
          <Sub>{card.sub}</Sub>
        </Card>
      ))}
    </Grid>
  );
};

export default InsightsSummaryCards;
export type { InsightsSummaryCardsProps };
