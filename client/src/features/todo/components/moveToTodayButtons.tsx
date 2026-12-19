import { styled } from "styled-components";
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

export const RowMoveButton = ({ todo }: { todo: Todo }) => {
  const { move, isPending } = useMoveTodosToToday();
  return (
    <TextButton
      type="button"
      disabled={isPending}
      aria-label={`${todo.title} 오늘로 옮기기`}
      onClick={() => void move([todo])}
    >
      오늘로 옮기기
    </TextButton>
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
