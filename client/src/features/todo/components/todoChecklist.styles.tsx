import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";

export const Group = styled.section`
  flex-shrink: 0;
  margin-bottom: 8px;
`;

export const GroupHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 4px;
  padding: 0 4px;
`;

export const GroupTitle = styled.h2<{ $overdue?: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: ${fontSize.caption};
  font-weight: 500;
  color: ${({ $overdue }) => ($overdue ? colors.danger.text : colors.text.tertiary)};
`;

export const GroupCount = styled.span`
  font-weight: 500;
  color: ${colors.text.secondary};
`;

export const GroupAction = styled.div`
  margin-left: auto;
`;

export const RowList = styled.ul`
  margin: 0;
  padding: 0;
`;
