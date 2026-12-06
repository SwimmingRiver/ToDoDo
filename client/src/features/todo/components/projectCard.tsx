import { memo, useState } from "react";
import type { Todo } from "../types";
import type { ProjectCardData } from "../utils/projectUtils";
import ChildTodoCard from "./childTodoCard";
import { TrashIcon, ChevronRight, ChevronDown, Plus, Circle, Loader, CheckCircle } from "lucide-react";
import BottomSheet from "@/shared/ui/bottomSheet/bottomSheet";
import type { BottomSheetOption } from "@/shared/ui/bottomSheet/bottomSheet";
import useMediaQuery from "@/shared/hooks/useMediaQuery";
import { useUpdateTodo } from "../hooks";
import { useToast, RecurrenceBadge, RecurrenceMissedBadge } from "@/shared";
import { statusColors, type Status } from "@/styles/statusColors";
import { getDaysLeft, getDueLabel } from "@/shared/utils/due";
import {
  CardContainer,
  CardHeader,
  CardLeft,
  CardRight,
  ColorDot,
  CardTitleGroup,
  CardTitle,
  CardSubtitle,
  OverdueBadge,
  IconButton,
  ProgressBar,
  ProgressFill,
  ExpandedArea,
  ChildTodoCardList,
  EmptyChildMessage,
  SheetDeleteButton,
  StatusDotButton,
} from "./projectCard.styles";

interface ProjectCardProps {
  data: ProjectCardData;
  isExpanded: boolean;
  onCardClick: (todo: Todo) => void;
  onToggleExpand: (id: string) => void;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
  onAddChild: (parentId: string) => void;
  /** 검색·필터 중일 때 걸린 하위 id. 주어지면 여기에 없는 하위는 흐리게 보여준다. */
  highlightedChildIds?: ReadonlySet<string>;
}

const ProjectCard = memo(({
  data,
  isExpanded,
  onCardClick,
  onToggleExpand,
  onEdit,
  onDelete,
  onAddChild,
  highlightedChildIds,
}: ProjectCardProps) => {
  const {
    todo,
    childTodos,
    progress,
    subtaskInfo,
    overdueInfo,
    recurringMissedCount,
  } = data;

  const { isOverdue, daysOver } = overdueInfo;
  const isMobile = useMediaQuery("tablet");
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);

  const updateTodo = useUpdateTodo();
  const toast = useToast();

  // 마감은 남아 있을 때만 부제에 붙인다. 지났으면 "N일 초과" 배지가, 완료했으면 의미가 없어서 뺀다.
  const now = new Date();
  const dueText =
    todo.dueAt && todo.status !== "done" && getDaysLeft(todo.dueAt, now) >= 0
      ? `마감 ${getDueLabel(todo.dueAt, now)}`
      : null;
  const subtitleText = [
    subtaskInfo.total > 0 ? `하위 할 일 ${subtaskInfo.total}개` : null,
    subtaskInfo.statusText,
    dueText,
  ]
    .filter(Boolean)
    .join(" · ");

  const STATUS_OPTIONS: BottomSheetOption<Status>[] = [
    { value: "todo", label: "할 일", icon: <Circle size={18} color={statusColors.todo.main} /> },
    { value: "doing", label: "진행 중", icon: <Loader size={18} color={statusColors.doing.main} /> },
    { value: "done", label: "완료", icon: <CheckCircle size={18} color={statusColors.done.main} /> },
  ];

  const handleStatusChange = (newStatus: Status) => {
    updateTodo.mutate(
      { ...todo, status: newStatus },
      {
        onSuccess: () =>
          toast.success("상태 변경", `"${todo.title}" 상태가 변경됐어요`),
        onError: () =>
          toast.error("변경 실패", "상태 변경 중 오류가 생겼어요"),
      }
    );
    setIsStatusOpen(false);
  };

  const handleChevronClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isMobile) setIsSheetOpen(true);
    else onToggleExpand(todo.id);
  };

  return (
    <>
      <CardContainer $isOverdue={isOverdue}>
        <CardHeader onClick={() => onCardClick(todo)}>
          <CardLeft>
            <StatusDotButton
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsStatusOpen(true);
              }}
              aria-label={`상태 변경, 지금: ${subtaskInfo.statusText}`}
            >
              <ColorDot $status={todo.status} />
            </StatusDotButton>
            <CardTitleGroup>
              {/* 카드 전체 클릭(마우스)과 별개로, 제목을 버튼으로 둬서 키보드·스크린리더로도
                  상세에 들어갈 수 있게 한다. 헤더 onClick과 겹쳐 두 번 이동하지 않게 전파를 막는다. */}
              <CardTitle
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCardClick(todo);
                }}
              >
                {todo.title}
              </CardTitle>
              <CardSubtitle>{subtitleText}</CardSubtitle>
            </CardTitleGroup>
            {todo.recurrenceId != null && <RecurrenceBadge />}
            {todo.recurrenceId != null && (
              <RecurrenceMissedBadge count={recurringMissedCount} />
            )}
            {isOverdue && <OverdueBadge>{daysOver}일 초과</OverdueBadge>}
          </CardLeft>
          <CardRight>
            {!isMobile && (
              <IconButton
                $variant="danger"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(todo.id);
                }}
                aria-label="할 일 삭제"
              >
                <TrashIcon size={15} />
              </IconButton>
            )}
            <IconButton
              $variant="expand"
              onClick={(e) => {
                if (todo.recurrence) return;
                e.stopPropagation();
                onAddChild(todo.id);
              }}
              disabled={todo.recurrence != null}
              aria-disabled={todo.recurrence != null}
              title={
                todo.recurrence != null
                  ? "반복 할 일에는 하위 작업을 추가할 수 없어요"
                  : undefined
              }
              aria-label="하위 작업 추가"
            >
              <Plus size={15} />
            </IconButton>
            <IconButton
              $variant="expand"
              onClick={handleChevronClick}
              aria-label={isExpanded ? "하위 할 일 접기" : "하위 할 일 펼치기"}
            >
              {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </IconButton>
          </CardRight>
        </CardHeader>
        <ProgressBar>
          <ProgressFill $progress={progress} $isOverdue={isOverdue} />
        </ProgressBar>
        {!isMobile && isExpanded && (
          <ExpandedArea>
            {childTodos.length === 0 ? (
              <EmptyChildMessage>하위 항목이 없어요</EmptyChildMessage>
            ) : (
              childTodos.map((childTodo) => (
                <ChildTodoCard
                  key={childTodo.id}
                  todo={childTodo}
                  onEdit={onEdit}
                  dimmed={
                    highlightedChildIds !== undefined &&
                    !highlightedChildIds.has(childTodo.id)
                  }
                />
              ))
            )}
          </ExpandedArea>
        )}
      </CardContainer>

      {isMobile && isSheetOpen && (
        <BottomSheet
          isOpen={true}
          onClose={() => setIsSheetOpen(false)}
          title={todo.title}
        >
          <ChildTodoCardList>
            {childTodos.length === 0 ? (
              <EmptyChildMessage>하위 항목이 없어요</EmptyChildMessage>
            ) : (
              childTodos.map((childTodo) => (
                <ChildTodoCard
                  key={childTodo.id}
                  todo={childTodo}
                  onEdit={onEdit}
                  dimmed={
                    highlightedChildIds !== undefined &&
                    !highlightedChildIds.has(childTodo.id)
                  }
                />
              ))
            )}
          </ChildTodoCardList>
          <SheetDeleteButton
            onClick={() => {
              setIsSheetOpen(false);
              onDelete(todo.id);
            }}
          >
            <TrashIcon size={15} /> 할 일 삭제
          </SheetDeleteButton>
        </BottomSheet>
      )}

      <BottomSheet
        isOpen={isStatusOpen}
        onClose={() => setIsStatusOpen(false)}
        title="상태 변경"
        options={STATUS_OPTIONS}
        selectedValue={todo.status}
        onSelect={handleStatusChange}
      />
    </>
  );
});

export default ProjectCard;
