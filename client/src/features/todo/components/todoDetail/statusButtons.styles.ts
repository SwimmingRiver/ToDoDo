import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";
import { radius } from "@/styles/radius";
import { statusColors, type Status } from "@/styles/statusColors";

export const StatusLabelRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
`;

export const StatusHint = styled.span`
  font-size: ${fontSize.caption};
  color: ${colors.text.tertiary};
`;

export const DoneText = styled.p`
  margin-top: 8px;
  font-size: ${fontSize.caption};
  color: ${colors.text.secondary};
`;

export const StatusLabel = styled.span`
  font-size: ${fontSize.body};
  font-weight: 600;
  color: ${colors.text.primary};
`;

export const StatusButtonRow = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
`;

export const StatusButton = styled.button<{ $status: Status }>`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 44px;
  padding: 0 8px;
  border: 1px solid ${colors.border.secondary};
  border-radius: ${radius.md};
  background-color: ${colors.background.primary};
  color: ${colors.text.secondary};
  font-size: ${fontSize.body};
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;

  &:hover {
    background-color: ${colors.background.secondary};
  }

  /* 테두리 두께를 바꾸면 글자가 밀리므로 안쪽 그림자로 2px처럼 보이게 한다. */
  &[aria-pressed="true"] {
    border-color: ${({ $status }) => statusColors[$status].main};
    box-shadow: inset 0 0 0 1px ${({ $status }) => statusColors[$status].main};
    background-color: ${({ $status }) => statusColors[$status].light};
    color: ${({ $status }) => statusColors[$status].main};
    cursor: default;
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 2px;
  }
`;
