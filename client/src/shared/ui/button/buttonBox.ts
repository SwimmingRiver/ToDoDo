import { css } from "styled-components";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";
import { radius } from "@/styles/radius";

/**
 * 창·목록·캘린더의 버튼이 함께 쓰는 크기(기준: 할 일 상세의 "저장"). 색은 각 버튼이 정한다.
 * 화면마다 높이·모서리·글자를 따로 적어 버튼이 제각각이던 일을 막는다.
 * 목록 위에 떠 있는 오늘 화면의 알약 버튼은 예외다.
 */
export const buttonBox = css`
  min-height: 44px;
  padding: 0 20px;
  border-radius: ${radius.md};
  font-size: ${fontSize.body};
  font-weight: 500;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 2px;
  }
`;
