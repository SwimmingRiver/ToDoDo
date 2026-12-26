import { styled } from "styled-components";
import { colors } from "@/styles/colors";

export const ReminderLabel = styled.label`
  font-size: 14px;
  font-weight: 600;
  color: ${colors.text.primary};
`;

/** 직접 입력 한 줄: [숫자] [단위] 전 */
export const CustomReminderRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
`;

export const CustomReminderSuffix = styled.span`
  font-size: 14px;
  color: ${colors.text.secondary};
`;

/** 마감 알림 칸이 비활성일 때 이유를 알린다(앱 ReminderField와 같은 문구). */
export const ReminderHint = styled.p`
  margin: -4px 0 0;
  font-size: 12px;
  color: ${colors.text.tertiary};
`;
