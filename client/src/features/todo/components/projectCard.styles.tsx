import { css, styled } from "styled-components";
import { colors } from "@/styles/colors";
import type { Status } from "@/styles/statusColors";
import { statusColors } from "@/styles/statusColors";
import type { Todo } from "../types";

export const CardContainer = styled.div<{ $isOverdue?: boolean }>`
  border-radius: 12px;
  overflow: hidden;
  flex-shrink: 0;
  border: 0.5px solid
    ${({ $isOverdue }) => ($isOverdue ? colors.danger.subtle : colors.border.tertiary)};
`;

export const CardHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  cursor: pointer;
`;

export const CardLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
`;

// 상태 변경 버튼 안의 점이라 상태 색을 쓴다(하위 할 일 점과 같은 의미).
// 기한 초과는 카드 테두리와 "N일 초과" 배지가 따로 알려 준다.
export const ColorDot = styled.span<{ $status: Status }>`
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background-color: ${({ $status }) => statusColors[$status].main};
  flex-shrink: 0;
`;

export const CardTitleGroup = styled.div`
  min-width: 0;
`;

export const CardTitle = styled.button`
  display: block;
  max-width: 100%;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
  margin: 0;
  color: var(--color-text-primary, ${colors.text.primary});
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const CardSubtitle = styled.p`
  font-size: 12px;
  color: var(--color-text-secondary, ${colors.text.secondary});
  margin: 2px 0 0;
`;

export const CardRight = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`;

export const OverdueBadge = styled.span`
  font-size: 11px;
  padding: 3px 8px;
  border-radius: var(--border-radius-md, 6px);
  background: var(--color-background-danger, ${colors.danger.background});
  color: var(--color-text-danger, ${colors.danger.text});
  white-space: nowrap;
`;

export const IconButton = styled.button<{
  $variant?: "default" | "danger" | "expand";
}>`
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 15px;
  padding: 0;
  color: ${({ $variant }) =>
    $variant === "danger"
      ? colors.danger.main
      : $variant === "expand"
        ? colors.text.secondary
        : colors.text.tertiary};

  &:hover {
    color: ${({ $variant }) =>
      $variant === "danger"
        ? colors.danger.text
        : $variant === "expand"
          ? colors.text.primary
          : colors.text.secondary};
  }

  @media (min-width: 768px) {
    min-width: 28px;
    min-height: 28px;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const ProgressBar = styled.div`
  height: 3px;
  background: var(--color-background-secondary, ${colors.background.secondary});
`;

export const ProgressFill = styled.div<{
  $progress: number;
  $isOverdue?: boolean;
}>`
  width: ${({ $progress }) => $progress}%;
  height: 100%;
  background-color: ${({ $isOverdue }) =>
    $isOverdue ? colors.danger.main : colors.brand.fill};
  transition: width 0.3s ease;
`;

export const ExpandedArea = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-top: 0.5px solid ${colors.border.tertiary};
  background: ${colors.background.secondary};
  max-height: 260px;
  overflow-y: auto;

  @media (min-width: 768px) {
    max-height: 400px;
  }
`;

export const ChildTodoCardList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
`;

export const EmptyChildMessage = styled.p`
  margin: 0;
  padding: 8px 4px;
  font-size: 12px;
  color: ${colors.text.tertiary};
  text-align: center;
`;

// 키보드로 상세에 들어갈 수 있게 버튼으로 둔다. 상세 화면에서는 이 카드가 <form> 안에
// 렌더되므로 type="button"을 고정해 클릭이 상위 할 일 저장(submit)으로 이어지지 않게 한다.
export const ChildCardTitle = styled.button.attrs({ type: "button" })`
  display: block;
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  text-align: left;
  font-size: 13px;
  font-weight: 400;
  margin: 0;
  color: ${colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;

  @media (min-width: 768px) {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
`;

export const PriorityHighMark = styled.span`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  color: ${colors.danger.main};
`;

export const ChildCardWrapper = styled.div<{
  $status: Status;
  $priority: Todo["priority"];
  $dimmed?: boolean;
}>`
  border-radius: 10px;
  transition: opacity 0.15s ease;
  border: 1px solid ${({ $status }) => statusColors[$status].border};
  overflow: hidden;
  flex-shrink: 0;
  background: ${colors.background.primary};

  ${({ $status }) =>
    $status === "done" &&
    css`
      ${ChildCardTitle} {
        text-decoration: line-through;
        color: ${colors.text.secondary};
      }
    `}

  ${({ $priority }) =>
    $priority === "high" &&
    css`
      border-left: 3px solid ${colors.danger.main};
    `}

  ${({ $dimmed }) =>
    $dimmed &&
    css`
      opacity: 0.45;

      &:hover,
      &:focus-within {
        opacity: 1;
      }
    `}

  @media (min-width: 768px) {
    min-width: 280px;
  }
`;

export const ChildCardContainer = styled.div`
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
`;

export const InlineStatusRow = styled.div`
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  border-top: 0.5px solid var(--color-border-tertiary, ${colors.border.tertiary});
  background: ${colors.background.secondary};
`;

export const StatusPill = styled.button<{ $status: Status; $isActive: boolean }>`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 20px;
  border: 1px solid ${({ $status }) => statusColors[$status].border};
  background: ${({ $isActive, $status }) =>
    $isActive ? statusColors[$status].light : "transparent"};
  color: ${({ $status }) => statusColors[$status].main};
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  &:hover {
    background: ${({ $status }) => statusColors[$status].light};
  }
`;

export const StatusDotTrigger = styled.button`
  background: none;
  border: none;
  padding: 2px;
  cursor: pointer;
  display: flex;
  align-items: center;
  flex-shrink: 0;
  border-radius: 50%;
`;

// 누르는 영역은 44px(터치 최소 크기)로 넓히고, 음수 여백으로 카드 레이아웃은 그대로 둔다.
export const StatusDotButton = styled.button`
  background: none;
  border: none;
  padding: 0;
  width: 44px;
  height: 44px;
  margin: -12px -12px -12px -14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: 50%;
`;

export const ChildCardLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
`;

export const ChildCardStatusDot = styled.span<{ $status: Status }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: ${({ $status }) => statusColors[$status].main};
  flex-shrink: 0;
`;

export const ChildCardRight = styled.div`
  display: flex;
  align-items: center;
  flex-shrink: 0;
`;

export const SheetDeleteButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 14px 16px;
  background: none;
  border: none;
  border-top: 0.5px solid var(--color-border-tertiary, ${colors.border.tertiary});
  color: ${colors.danger.main};
  font-size: 14px;
  cursor: pointer;
  &:hover {
    color: ${colors.danger.text};
  }
`;

