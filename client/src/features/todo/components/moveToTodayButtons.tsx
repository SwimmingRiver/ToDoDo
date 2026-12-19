import { styled } from "styled-components";
import { CalendarArrowDown } from "lucide-react";
import { media } from "@/styles/breakpoints";
import { colors } from "@/styles/colors";
import type { Todo } from "../types";
import { useMoveTodosToToday } from "../hooks/useMoveTodosToToday";

// 꾸밈 없는 텍스트 버튼. /todo 목록과 /today에서 같이 쓴다.
const TextButton = styled.button`
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 8px;
  border: none;
  background: none;
  font: inherit;
  font-size: 13px;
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

// 좁은 폭에서 텍스트 대신 아이콘만 보인다. 터치 영역은 44px을 유지한다.
const NarrowIcon = styled(CalendarArrowDown)`
  display: none;
  ${media.mobile} {
    display: block;
  }
`;
const WideText = styled.span`
  ${media.mobile} {
    display: none;
  }
`;
const IconButton = styled(TextButton)`
  ${media.mobile} {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    padding: 0;
  }
`;

interface RowMoveButtonProps {
  todo: Todo;
  /** 좁은 폭(모바일)에서 텍스트 대신 아이콘으로 보여 제목 자리를 넓힌다. */
  iconOnlyNarrow?: boolean;
}

export const RowMoveButton = ({ todo, iconOnlyNarrow = false }: RowMoveButtonProps) => {
  const { move, isPending } = useMoveTodosToToday();
  const Button = iconOnlyNarrow ? IconButton : TextButton;
  return (
    <Button
      type="button"
      disabled={isPending}
      aria-label={`${todo.title} 오늘로 옮기기`}
      title={iconOnlyNarrow ? "오늘로 옮기기" : undefined}
      onClick={() => void move([todo])}
    >
      {iconOnlyNarrow ? (
        <>
          <WideText>오늘로 옮기기</WideText>
          <NarrowIcon size={20} aria-hidden="true" />
        </>
      ) : (
        "오늘로 옮기기"
      )}
    </Button>
  );
};

interface SectionMoveAllButtonProps {
  todos: Todo[];
  /** 화면에 보이지 않는 항목까지 옮길 때, 옮겨질 전체 개수를 라벨에 드러낸다. */
  showCount?: boolean;
}

export const SectionMoveAllButton = ({ todos, showCount = false }: SectionMoveAllButtonProps) => {
  const { move, isPending } = useMoveTodosToToday();
  return (
    <TextButton type="button" disabled={isPending} onClick={() => void move(todos)}>
      {showCount ? `${todos.length}개 ` : ""}모두 오늘로 옮기기
    </TextButton>
  );
};
