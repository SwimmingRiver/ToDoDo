import { styled } from "styled-components";
import { media } from "../../../styles/breakpoints";
import { colors } from "@/styles/colors";

// 목록은 가운데 720px 단 하나다. 제목과 메타가 1200px씩 떨어지지 않게 하고, 양옆은 비워 둔다.
const TodoListContainer = styled.div`
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 8px;
  overflow: hidden;

  ${media.mobile} {
    padding: 12px 8px;
  }
`;

// 불러오는 동안의 골격도 같은 단 폭에 맞춘다. 전체 폭으로 그렸다가 목록이 뜨며 720px로 줄면 화면이 튄다.
const TodoListLoadingColumn = styled.div`
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
`;

// 데스크톱: 단 안 오른쪽의 보통 크기 버튼. 모바일은 아래에 고정된 한 줄에서 폭을 나눠 쓴다.
const AddButton = styled.button`
  height: 40px;
  padding: 0 20px;
  flex-shrink: 0;
  background-color: ${colors.brand.strong};
  color: ${colors.brand.onStrong};
  font-size: 14px;
  font-weight: 500;
  border: none;
  border-radius: var(--border-radius-lg, 10px);
  cursor: pointer;
  margin: 0 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: background-color 0.2s ease;

  &:hover {
    background-color: ${colors.brand.strongHover};
  }

  ${media.mobile} {
    height: 44px;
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
  height: 40px;
  padding: 0 16px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  background-color: ${colors.brand.tint};
  color: ${colors.brand.strong};
  font-size: 14px;
  font-weight: 500;
  border: none;
  border-radius: var(--border-radius-lg, 10px);
  cursor: pointer;

  &:hover {
    background-color: color-mix(in srgb, ${colors.brand.strong} 12%, ${colors.brand.tint});
  }

  ${media.mobile} {
    height: 44px;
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
  TodoListLoadingColumn,
  AddButton,
  AddButtonRow,
  AiPlanButton,
  ListWrapper,
};
