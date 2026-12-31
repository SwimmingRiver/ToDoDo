import { styled } from "styled-components";
import { media } from "../../../styles/breakpoints";
import { colors } from "@/styles/colors";
import { buttonBox } from "@/shared/ui/button";

// 오늘·보드 화면과 같은 전체 폭.
const TodoListContainer = styled.div`
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 8px 16px;
  overflow: hidden;

  ${media.mobile} {
    padding: 12px 16px;
  }
`;

// 데스크톱: 오른쪽의 보통 크기 버튼. 모바일은 아래에 고정된 한 줄에서 폭을 나눠 쓴다.
const AddButton = styled.button`
  ${buttonBox}
  flex-shrink: 0;
  background-color: ${colors.brand.strong};
  color: ${colors.brand.onStrong};
  border: none;
  margin: 0 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: background-color 0.2s ease;

  &:hover {
    background-color: ${colors.brand.strongHover};
  }
`;

const AddButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  flex-shrink: 0;

  ${media.mobile} {
    & > ${AddButton} {
      flex: 1;
    }
  }
`;

const AiPlanButton = styled.button`
  ${buttonBox}
  padding: 0 16px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  background-color: ${colors.brand.tint};
  color: ${colors.brand.strong};
  border: none;

  &:hover {
    background-color: color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint});
  }
`;

const ListWrapper = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
`;

export {
  TodoListContainer,
  AddButton,
  AddButtonRow,
  AiPlanButton,
  ListWrapper,
};
