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

export const SectionMoveAllButton = ({ todos }: { todos: Todo[] }) => {
  const { move, isPending } = useMoveTodosToToday();
  return (
    <TextButton type="button" disabled={isPending} onClick={() => void move(todos)}>
      모두 오늘로 옮기기
    </TextButton>
  );
};
