import { css } from "styled-components";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";
import { radius } from "@/styles/radius";

/** 탭·보기 전환이 함께 쓰는 회색 상자. 폭과 바깥 여백은 쓰는 쪽이 정한다. */
export const segmentGroup = css`
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: ${colors.background.secondary};
`;

/** 상자 안의 한 칸. 고른 상태는 aria 속성으로 정해 보이는 모양과 화면낭독이 어긋나지 않게 한다. */
export const segmentItem = css`
  position: relative;
  height: 34px;
  padding: 0 8px;
  border: none;
  border-radius: ${radius.md};
  background: transparent;
  color: ${colors.text.secondary};
  font-size: ${fontSize.sub};
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  /* 보이는 높이는 34px, 누르는 높이는 44px */
  &::after {
    content: "";
    position: absolute;
    inset: -5px 0;
  }

  &:hover {
    color: ${colors.text.primary};
  }

  &[aria-selected="true"],
  &[aria-pressed="true"] {
    background: ${colors.surface.raised};
    color: ${colors.brand.strong};
    box-shadow: 0 0 0 0.5px ${colors.border.tertiary};
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 1px;
  }
`;
