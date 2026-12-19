import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { radius } from "@/styles/radius";

// 터치 영역 44px을 위해 × 버튼이 칩 밖으로 8px 번진다. 줄바꿈된 칩끼리 터치 영역이
// 겹치지 않도록 줄 간격(row-gap)을 16px로 둔다.
const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px 8px;
  padding: 0 16px 8px;
`;

// brand.strong 글자 + brand.tint 배경: 라이트 5.54:1 (AA 4.5:1 이상).
const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-height: 28px;
  padding: 0 4px 0 10px;
  font-size: 13px;
  font-weight: 600;
  color: ${colors.brand.strong};
  background-color: ${colors.brand.tint};
  border-radius: ${radius.sm};
  box-sizing: border-box;
`;

const CancelButton = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  /* 보이는 크기 28px + 패딩 8px씩 = 44px, 음수 마진으로 칩 크기는 유지 */
  box-sizing: content-box;
  width: 28px;
  height: 28px;
  padding: 8px;
  margin: -8px -8px -8px -4px;
  color: inherit;
  background: none;
  border: none;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: -6px;
    border-radius: ${radius.sm};
  }
`;

// 보이는 크기는 28px 그대로, ::before를 위아래 8px씩 넓혀 터치 영역 44px을 만든다.
// 가로는 글자 폭이 44px보다 넓으므로 늘리지 않는다(옆 칩의 × 터치 영역과 겹치지 않게).
const RestoreButton = styled.button`
  position: relative;
  min-height: 28px;
  padding: 0 4px;
  font-size: 13px;
  color: ${colors.brand.strong};
  background: none;
  border: none;
  text-decoration: underline;
  cursor: pointer;

  &::before {
    content: "";
    position: absolute;
    inset: -8px 0;
  }

  &:focus-visible {
    outline: 2px solid ${colors.brand.strong};
    outline-offset: 2px;
  }
`;

export { Row, Chip, CancelButton, RestoreButton };
