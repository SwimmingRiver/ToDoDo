import type { ReactNode } from "react";
import { Container, Header, Title } from "./todaySection.styles";

interface TodaySectionProps {
  /**
   * "남은 일"은 완료 안 된 전부(시작 전 포함). 보드·상태의 "진행 중"(doing)과 섞이지 않게 목록 탭과 같은 말을 쓴다.
   * "놓친 일"은 오늘 화면에서 날짜가 지난 미완료, "못 한 일"은 지난 날짜를 골랐을 때의 미완료 섹션이다.
   */
  title: "놓친 일" | "남은 일" | "못 한 일" | "완료";
  children: ReactNode;
  /** 제목 줄 오른쪽에 놓는 구간 단위 액션(놓친 일의 "모두 오늘로 옮기기"). */
  action?: ReactNode;
}

const TodaySection = ({ title, children, action }: TodaySectionProps) => {
  return (
    <Container>
      {action ? (
        <Header>
          <Title>{title}</Title>
          {action}
        </Header>
      ) : (
        <Title>{title}</Title>
      )}
      {children}
    </Container>
  );
};

export default TodaySection;
