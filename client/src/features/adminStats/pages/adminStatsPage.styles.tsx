import { styled } from "styled-components";
import { colors } from "@/styles/colors";

const AdminStatsContainer = styled.div`
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const AdminStatsBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
`;

const UnitBar = styled.div`
  display: flex;
  gap: 8px;
`;

const UnitButton = styled.button<{ $active: boolean }>`
  padding: 6px 12px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  border-radius: 999px;
  border: 1px solid
    ${({ $active }) => ($active ? colors.brand.strong : colors.border.secondary)};
  color: ${({ $active }) => ($active ? colors.brand.strong : colors.text.secondary)};
  background-color: ${colors.background.primary};
`;

const EmptyText = styled.p`
  margin: 24px 0;
  text-align: center;
  font-size: 14px;
  color: ${colors.text.tertiary};
`;

const CardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
`;

const Card = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid ${colors.border.secondary};
  background-color: ${colors.background.primary};
`;

const CardLabel = styled.span`
  font-size: 12px;
  color: ${colors.text.secondary};
`;

const CardValue = styled.strong`
  font-size: 24px;
  color: ${colors.brand.strong};
`;

const CardSub = styled.span`
  font-size: 12px;
  color: ${colors.text.tertiary};
`;

const SummaryBasis = styled.p`
  margin: 0 0 8px;
  font-size: 12px;
  color: ${colors.text.tertiary};
`;

const StaleWarning = styled.p`
  margin: 0 0 12px;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 13px;
  background: ${colors.danger.background};
  color: ${colors.danger.text};
`;

const TableWrap = styled.div`
  overflow-x: auto;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  white-space: nowrap;

  th,
  td {
    padding: 8px 10px;
    text-align: right;
    border-bottom: 1px solid ${colors.border.secondary};
    color: ${colors.text.secondary};
  }

  th:first-child,
  td:first-child {
    text-align: left;
  }

  th {
    font-weight: 600;
    color: ${colors.text.primary};
  }
`;

const Caption = styled.caption`
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
`;

const HintList = styled.ul`
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
  color: ${colors.text.tertiary};
`;

const MissingCell = styled.td`
  text-align: center !important;
  color: ${colors.text.tertiary} !important;
`;

const Note = styled.small`
  margin-left: 6px;
  font-size: 11px;
  color: ${colors.text.tertiary};
`;

export {
  AdminStatsContainer,
  AdminStatsBody,
  UnitBar,
  UnitButton,
  EmptyText,
  CardGrid,
  Card,
  CardLabel,
  CardValue,
  CardSub,
  SummaryBasis,
  StaleWarning,
  TableWrap,
  Table,
  MissingCell,
  Caption,
  HintList,
  Note,
};
