import { useState } from "react";
import type { Todo } from "@/features/todo/types";
import { getMissedLabel } from "@/shared/utils/due";
import { RowMoveButton, SectionMoveAllButton } from "@/features/todo/components/moveToTodayButtons";
import TodaySection from "./todaySection";
import TodayTodoItem from "./todayTodoItem";
import { List, MoreButton } from "./missedSection.styles";

/** 한 번에 보여줄 최대 개수. 밀린 일이 많아도 오늘 할 일이 화면 아래로 밀려나지 않게 접는다. */
const VISIBLE_LIMIT = 5;

interface MissedSectionProps {
  todos: Todo[];
  selectedDate: string;
  onToggleDone: (todo: Todo) => void;
}

const MissedSection = ({ todos, selectedDate, onToggleDone }: MissedSectionProps) => {
  const [expanded, setExpanded] = useState(false);

  if (todos.length === 0) return null;

  const visible = expanded ? todos : todos.slice(0, VISIBLE_LIMIT);
  const hiddenCount = todos.length - visible.length;
  const now = new Date();

  return (
    <TodaySection title="놓친 일" action={<SectionMoveAllButton todos={todos} showCount={hiddenCount > 0} />}>
      <List>
        {visible.map((todo) => (
          <TodayTodoItem
            key={todo.id}
            todo={todo}
            selectedDate={selectedDate}
            onToggleDone={onToggleDone}
            trailingLabel={getMissedLabel(todo, now)}
            trailingAction={<RowMoveButton todo={todo} />}
          />
        ))}
      </List>
      {hiddenCount > 0 && (
        <MoreButton type="button" onClick={() => setExpanded(true)}>
          {hiddenCount}개 더 보기
        </MoreButton>
      )}
    </TodaySection>
  );
};

export default MissedSection;
