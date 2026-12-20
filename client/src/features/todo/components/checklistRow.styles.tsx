import { styled, css } from "styled-components";
import { colors } from "@/styles/colors";
import { media } from "@/styles/breakpoints";
import { statusColors, type Status } from "@/styles/statusColors";

export const RowItem = styled.li`
  list-style: none;
  transition: opacity 0.15s ease;

  &[data-dimmed="true"] {
    opacity: 0.45;

    &:hover,
    &:focus-within {
      opacity: 1;
    }
  }
`;

export const RowLine = styled.div<{ $child?: boolean }>`
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: ${({ $child }) => ($child ? "44px" : "46px")};
  padding: 0 4px;
  border-bottom: 1px solid ${colors.border.tertiary};

  /* 좁은 폭: 한 줄에 배지·진행·버튼이 다 들어가면 제목이 거의 안 보인다.
     첫 줄은 링·제목·동작·메뉴, 둘째 줄은 제목 아래에 메타(지남·하위 진행)를 둔다. */
  ${media.mobile} {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) auto auto;
    column-gap: 0;
    row-gap: 0;
    align-items: center;
  }
`;

const ringColor = (status: Status, overdue?: boolean) =>
  overdue ? colors.danger.main : statusColors[status].main;

/** 상태를 나타내는 링. 누르는 동작은 RingButton이 맡는다. */
export const StatusRing = styled.span<{
  $status: Status;
  $overdue?: boolean;
  $size: number;
}>`
  position: relative;
  flex: none;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: 50%;
  border: 2px solid ${({ $status, $overdue }) => ringColor($status, $overdue)};

  ${({ $status }) =>
    $status === "doing" &&
    css`
      background: conic-gradient(${statusColors.doing.main} 0 50%, transparent 0);
    `}

  ${({ $status }) =>
    $status === "done" &&
    css`
      background: ${statusColors.done.main};

      &::after {
        content: "";
        position: absolute;
        left: 50%;
        top: 45%;
        width: 5px;
        height: 10px;
        border: solid ${colors.brand.onStrong};
        border-width: 0 2px 2px 0;
        transform: translate(-50%, -50%) rotate(45deg);
      }
    `}
`;

// 링은 22px 그대로 두고 누르는 영역만 44px로 넓힌다. 음수 여백으로 한 줄 레이아웃은 유지한다.
export const RingButton = styled.button`
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: 0 -11px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: none;
  cursor: pointer;

  ${media.mobile} {
    grid-column: 1;
    grid-row: 1;
  }
`;

export const TitleButton = styled.button<{ $done?: boolean }>`
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 15px;
  text-align: left;
  cursor: pointer;
  color: ${colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  ${({ $done }) =>
    $done &&
    css`
      text-decoration: line-through;
      color: ${colors.text.secondary};
    `}

  &:hover {
    text-decoration: underline;
  }

  ${media.mobile} {
    grid-column: 2;
    grid-row: 1;
    /* 칸 사이 간격 대신 여백으로 줘서, 동작 칸이 없는 행에서 빈 칸의 간격이 낭비되지 않게 한다. */
    margin: 0 10px;
  }
`;

export const Meta = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  font-size: 13px;
  color: ${colors.text.secondary};

  ${media.mobile} {
    grid-column: 2 / -1;
    grid-row: 2;
    flex-shrink: 1;
    flex-wrap: wrap;
    gap: 2px 10px;
    min-width: 0;
    margin-left: 10px;
    padding-bottom: 8px;

    /* 보여 줄 메타가 없으면 둘째 줄 자체를 없앤다. */
    &:empty {
      display: none;
    }
  }
`;

/** 부모가 넘긴 행 동작(예: 오늘로 옮기기)을 감싼다. 넓은 폭에서는 레이아웃에 영향이 없다. */
export const ActionSlot = styled.div`
  display: contents;

  ${media.mobile} {
    display: flex;
    align-items: center;
    grid-column: 3;
    grid-row: 1;
  }
`;

export const PriorityMark = styled.span`
  color: ${colors.danger.text};
  font-weight: 700;
`;

export const DateText = styled.span<{ $overdue?: boolean }>`
  white-space: nowrap;
  ${({ $overdue }) =>
    $overdue &&
    css`
      color: ${colors.danger.text};
      font-weight: 600;
    `}
`;

export const ProgressToggle = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-height: 44px;
  padding: 0 4px;
  border: none;
  background: none;
  font: inherit;
  font-size: 13px;
  color: ${colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${colors.text.primary};
  }

  /* 둘째 줄에서는 눌리는 영역(44px)이 줄 높이를 키우지 않게 위아래로 겹쳐 둔다. */
  ${media.mobile} {
    margin: -8px 0;
  }
`;

export const MenuWrap = styled.div`
  position: relative;
  flex-shrink: 0;

  ${media.mobile} {
    grid-column: 4;
    grid-row: 1;
  }
`;

export const MoreButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: none;
  color: ${colors.text.secondary};
  cursor: pointer;

  &:hover {
    color: ${colors.text.primary};
    background: ${colors.background.secondary};
  }
`;

export const Menu = styled.div`
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 20;
  min-width: 150px;
  padding: 4px;
  border: 1px solid ${colors.border.tertiary};
  border-radius: 10px;
  background: ${colors.surface.overlay};
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.12);
`;

export const MenuItem = styled.button<{ $danger?: boolean }>`
  display: block;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: none;
  border-radius: 6px;
  background: none;
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  color: ${({ $danger }) => ($danger ? colors.danger.text : colors.text.primary)};

  &:hover:not([aria-disabled="true"]) {
    background: ${colors.background.secondary};
  }

  &[aria-disabled="true"] {
    color: ${colors.text.tertiary};
    cursor: not-allowed;
  }
`;

export const ChildList = styled.ul`
  margin: 0 0 0 15px;
  padding: 0 0 0 20px;
  border-left: 2px solid ${colors.border.tertiary};
`;
