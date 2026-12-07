import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { rollupSnapshots, type AdminStatsSnapshot } from "@tododo/core/dist/adminStats/index.js";
import { useIsOperator } from "@/features/feedback/hooks";
import { useAdminStats } from "../hooks";
import StatsSummary from "../components/statsSummary";
import StatsTable from "../components/statsTable";
import { AdminStatsContainer, AdminStatsBody, UnitBar, UnitButton, EmptyText } from "./adminStatsPage.styles";

type Unit = "day" | "week" | "month";

const UNITS: { value: Unit; label: string; days: number }[] = [
  { value: "day", label: "일", days: 30 },
  { value: "week", label: "주", days: 90 },
  { value: "month", label: "월", days: 365 },
];

// YYYY-MM-DD 문자열만으로 계산한다(로컬 타임존 게터 금지).
const datesBack = (newest: string, days: number): string[] => {
  const [y, m, d] = newest.split("-").map(Number);
  const base = Date.UTC(y, m - 1, d);
  return Array.from({ length: days }, (_, i) => new Date(base - i * 86_400_000).toISOString().slice(0, 10));
};

// 디스코드 링크로만 진입하는 운영자 전용 화면. 사이드바·드로어에는 링크를 두지 않는다.
const AdminStatsPage = () => {
  const { isOperator, isLoading } = useIsOperator();
  const [unit, setUnit] = useState<Unit>("day");
  const days = UNITS.find((u) => u.value === unit)!.days;
  const { data, isError, isPending } = useAdminStats(isOperator, days);

  const rows = useMemo(() => {
    if (!data || data.length === 0) return [];
    const byDate = new Map<string, AdminStatsSnapshot>(data.map((s) => [s.date, s]));
    // 가장 오래된 스냅샷보다 이전 날짜는 "스냅샷 없음"만 늘어서 잘라 낸다(중간 빈 날은 유지).
    const oldest = data[data.length - 1].date;
    const dates = datesBack(data[0].date, days).filter((d) => d >= oldest);
    return rollupSnapshots(dates, byDate, unit);
  }, [data, days, unit]);

  if (isLoading) return null;
  if (!isOperator) return <Navigate to="/today" replace />;

  return (
    <AdminStatsContainer>
      <AdminStatsBody>
        <UnitBar role="group" aria-label="보기 단위">
          {UNITS.map(({ value, label }) => (
            <UnitButton key={value} type="button" $active={unit === value} aria-pressed={unit === value} onClick={() => setUnit(value)}>
              {label}
            </UnitButton>
          ))}
        </UnitBar>
        {isError && <EmptyText role="alert">통계를 불러오지 못했어요. 잠시 후 새로고침해 주세요.</EmptyText>}
        {isPending && !isError && <EmptyText role="status">불러오는 중…</EmptyText>}
        {data && data.length === 0 && <EmptyText>아직 쌓인 통계가 없어요</EmptyText>}
        {data && data.length > 0 && (
          <>
            <StatsSummary latest={data[0]} previous={data[1]} />
            <StatsTable rows={rows} unit={unit} />
          </>
        )}
      </AdminStatsBody>
    </AdminStatsContainer>
  );
};

export default AdminStatsPage;
