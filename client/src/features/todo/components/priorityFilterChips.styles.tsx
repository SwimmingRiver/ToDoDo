import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { media } from "@/styles/breakpoints";

// wrap: 오른쪽 끝에 목록·보드 전환(trailing)이 붙으면 320px 폭에서 한 줄에 다 안 들어간다
// (칩 173 + 간격 8 + 전환 129 > 304). 넘쳐서 가로 스크롤이 생기는 대신 전환이 다음 줄 오른쪽으로 내려간다.
const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;

  ${media.mobile} {
    margin-bottom: 4px;
  }
`;

const Chip = styled.button`
  height: 32px;
  padding: 0 14px;
  border-radius: 16px;
  border: 1px solid ${colors.border.tertiary};
  background: ${colors.background.secondary};
  color: ${colors.text.secondary};
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;

  &:hover {
    border-color: ${colors.brand.strong};
  }

  &[aria-pressed="true"] {
    background: ${colors.brand.tint};
    border-color: ${colors.brand.strong};
    color: ${colors.brand.strong};
  }
`;

export { ChipRow, Chip };
