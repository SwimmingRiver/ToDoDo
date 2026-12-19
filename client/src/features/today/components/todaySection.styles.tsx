import { styled } from "styled-components";
import { colors } from "@/styles/colors";

const Container = styled.section`
  padding: 12px 16px;
`;

const Title = styled.h2`
  margin: 0 0 8px 0;
  font-size: 12px;
  font-weight: 500;
  color: ${colors.text.tertiary};
`;

// 제목 옆 액션(44px 터치 타겟)이 들어가도 제목 아래 간격이 늘지 않게 음수 마진으로 상쇄한다.
const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: -12px 0 -2px 0;

  & > h2 {
    margin: 0;
  }
`;

export { Container, Header, Title };
