import { styled } from "styled-components";
import { Link } from "react-router-dom";
import { colors } from "@/styles/colors";

// 목록의 `남은 일 | 완료` 탭(전체 폭)과 구분되도록 내용 폭만 차지하는 작은 묶음으로 둔다.
// 칩 줄 안에서 오른쪽 끝으로 민다. 좁은 화면에서도 칩에 눌려 줄어들지 않게 한다.
export const SwitchGroup = styled.nav`
  display: inline-flex;
  margin-left: auto;
  flex-shrink: 0;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: ${colors.background.secondary};
`;

export const SwitchLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 26px; /* + 묶음 padding 3px*2 = 32px, 옆 칩과 같은 높이 */
  padding: 0 10px;
  border-radius: 8px;
  color: ${colors.text.secondary};
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    color: ${colors.text.primary};
  }

  &[aria-current="page"] {
    background: ${colors.surface.raised};
    color: ${colors.brand.strong};
    box-shadow: 0 0 0 0.5px ${colors.border.tertiary};
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 1px;
  }
`;
