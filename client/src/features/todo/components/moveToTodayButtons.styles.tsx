import { styled } from "styled-components";
import { colors } from "@/styles/colors";
import { fontSize } from "@/styles/fontSize";

// 꾸밈 없는 텍스트 버튼. /todo 목록, /today, 게스트 체험에서 같이 쓴다.
// 체험은 Firestore를 불러오지 않아야 하므로 저장 훅을 쓰는 moveToTodayButtons와 파일을 나눴다.
const TextButton = styled.button`
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 8px;
  border: none;
  background: none;
  font: inherit;
  font-size: ${fontSize.sub};
  font-weight: 600;
  white-space: nowrap;
  color: ${colors.brand.strong};
  cursor: pointer;

  &:hover:not(:disabled) {
    text-decoration: underline;
  }

  &:disabled {
    color: ${colors.text.secondary};
    cursor: default;
  }
`;

export { TextButton };
