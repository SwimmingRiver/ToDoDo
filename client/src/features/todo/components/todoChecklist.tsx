import type { ReactNode } from "react";
import type { Todo } from "../types";
import type { ProjectCardData } from "../utils/projectUtils";
import type { ListSection } from "../utils/listSections";
import ChecklistRow from "./checklistRow";
import {
  Group,
  GroupHeader,
  GroupTitle,
  GroupCount,
  GroupAction,
  RowList,
} from "./todoChecklist.styles";

export interface TodoChecklistProps {
  sections: { section: ListSection; cards: ProjectCardData[] }[];
  isProjectExpanded: (id: string) => boolean;
  highlightedChildIds?: ReadonlySet<string>;
  onOpen: (todo: Todo) => void;
  onToggleExpand: (id: string) => void;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
  onAddChild: (parentId: string) => void;
  onToggleDone: (todo: Todo) => void;
  onStatusOpen: () => void;
  /** 구간 머리 오른쪽 동작 자리(예: 모두 오늘로 옮기기). */
  sectionAction?: (section: ListSection) => ReactNode;
  /** 행 오른쪽 동작 자리(예: 오늘로 옮기기). */
  rowAction?: (todo: Todo) => ReactNode;
}

/** 시간 구간별 한 줄 체크리스트. 빈 구간은 그리지 않는다. */
const TodoChecklist = ({
  sections,
  isProjectExpanded,
  highlightedChildIds,
  onOpen,
  onToggleExpand,
  onEdit,
  onDelete,
  onAddChild,
  onToggleDone,
  onStatusOpen,
  sectionAction,
  rowAction,
}: TodoChecklistProps) => (
  <>
    {sections
      .filter(({ cards }) => cards.length > 0)
      .map(({ section, cards }) => {
        const headingId = `list-section-${section.id}`;
        const action = sectionAction?.(section);
        return (
          <Group key={section.id} aria-labelledby={headingId}>
            <GroupHeader>
              <GroupTitle id={headingId} $overdue={section.id === "overdue"}>
                {section.title}
                <GroupCount>{cards.length}</GroupCount>
              </GroupTitle>
              {action && <GroupAction>{action}</GroupAction>}
            </GroupHeader>
            <RowList>
              {cards.map((card) => (
                <ChecklistRow
                  key={card.todo.id}
                  data={card}
                  isExpanded={isProjectExpanded(card.todo.id)}
                  highlightedChildIds={highlightedChildIds}
                  onOpen={onOpen}
                  onToggleExpand={onToggleExpand}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onAddChild={onAddChild}
                  onToggleDone={onToggleDone}
                  onStatusOpen={onStatusOpen}
                  rowAction={rowAction}
                />
              ))}
            </RowList>
          </Group>
        );
      })}
  </>
);

export default TodoChecklist;
