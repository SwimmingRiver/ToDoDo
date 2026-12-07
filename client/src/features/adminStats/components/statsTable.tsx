import type { StatsRow } from "@tododo/core/dist/adminStats/index.js";
import { TableWrap, Table, MissingCell, Note } from "../pages/adminStatsPage.styles";

const HINT_ACTIVE = "앱·웹을 연 시각 기준 근사예요";
const HINT_PAID = "해지와 상쇄된 순증이에요";

const sum3 = (a: number, b: number, c: number) => a + b + c;

const netText = (n: number | null) => (n === null ? "" : n > 0 ? ` (+${n})` : n < 0 ? ` (${n})` : " (0)");

const StatsTable = ({ rows, unit }: { rows: StatsRow[]; unit: "day" | "week" | "month" }) => (
  <TableWrap>
    <Table>
      <thead>
        <tr>
          <th>날짜</th>
          <th>가입</th>
          <th title={HINT_ACTIVE}>1일 활성</th>
          <th title={HINT_ACTIVE}>7일 활성</th>
          <th title={HINT_ACTIVE}>재방문</th>
          <th>새 체험</th>
          <th title={HINT_PAID}>유료(순증)</th>
          <th>할 일(자동 포함)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const s = row.snapshot;
          if (!s) {
            return (
              <tr key={row.label}>
                <td>{row.label}</td>
                <MissingCell colSpan={7}>스냅샷 없음</MissingCell>
              </tr>
            );
          }
          const { returned, cohortSize } = s.returning;
          const ts = s.billing.trialStarted;
          const p = s.billing.activePaid;
          return (
            <tr key={row.label}>
              <td>
                {row.label}
                {unit !== "day" && row.missingDays > 0 && <Note>{row.missingDays}일 빠짐</Note>}
              </td>
              <td>{s.signups.total}</td>
              <td>{s.active.d1}</td>
              <td>{s.active.d7}</td>
              <td>{cohortSize === 0 ? "—" : `${returned}/${cohortSize}`}</td>
              <td>{sum3(ts.web, ts.apple, ts.google)}</td>
              <td>
                {sum3(p.paddle, p.apple, p.google)}
                {netText(row.paidNetChange)}
              </td>
              <td>{s.todos.created}</td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  </TableWrap>
);

export default StatsTable;
