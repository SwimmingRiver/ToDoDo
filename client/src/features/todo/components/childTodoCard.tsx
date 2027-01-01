import { memo, useState } from "react";
import { Flag, PencilIcon, TrashIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ConfirmModal, useToast } from "@/shared";
import { useDeleteTodo, useUpdateTodo } from "../hooks";
import type { Todo } from "../types";
import type { Status } from "@/styles/statusColors";
import {
  ChildCardWrapper,
  ChildCardContainer,
  ChildCardLeft,
  ChildCardStatusDot,
  ChildCardTitle,
  ChildCardRight,
  IconButton,
  InlineStatusRow,
  StatusPill,
  StatusDotButton,
  PriorityHighMark,
} from "./projectCard.styles";

const STATUS_LABELS: Record<Status, string> = {
  todo: "할 일",
  doing: "진행 중",
  done: "완료",
};

const ChildTodoCard = memo(({
  todo,
  onEdit,
  dimmed = false,
}: {
  todo: Todo;
  onEdit: (todo: Todo) => void;
  /** 검색·필터에 안 걸린 하위를 맥락으로만 보여줄 때 흐리게 표시(클릭·메뉴는 그대로) */
  dimmed?: boolean;
}) => {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const deleteTodo = useDeleteTodo();
  const updateTodo = useUpdateTodo({ statusOnly: true });
  const navigate = useNavigate();
  const toast = useToast();

  const handleDelete = () => {
    deleteTodo.mutate(todo.id, {
      onSuccess: () => {
        setIsDeleteOpen(false);
        toast.success("삭제 완료", `"${todo.title}" 할 일이 삭제됐어요`);
      },
      onError: () => {
        setIsDeleteOpen(false);
        toast.error("삭제 실패", "할 일 삭제 중 오류가 생겼어요");
      },
    });
  };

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

  return (
    <>
      <ConfirmModal
        isOpen={isDeleteOpen}
        title="할 일 삭제"
        message={`"${todo.title}"을(를) 삭제할까요?`}
        confirmText="삭제"
        cancelText="취소"
        onConfirm={handleDelete}
        onCancel={() => setIsDeleteOpen(false)}
      />
      <ChildCardWrapper
        $status={todo.status}
        $dimmed={dimmed}
        data-dimmed={dimmed || undefined}
      >
        <ChildCardContainer>
          <ChildCardLeft>
            {/* 상세 화면에서는 이 카드가 <form> 안에 렌더된다. type이 없으면 기본값 submit이라
                클릭이 상위 할 일 저장으로 이어지므로 모든 버튼에 type="button"을 명시한다. */}
            <StatusDotButton
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsStatusOpen(!isStatusOpen);
              }}
              aria-label="상태 변경"
            >
              <ChildCardStatusDot $status={todo.status} />
            </StatusDotButton>
            <ChildCardTitle onClick={() => navigate(`/todo/${todo.id}`, { state: { fromParent: true } })}>
              {todo.title}
            </ChildCardTitle>
            {todo.priority === "high" && (
              <PriorityHighMark role="img" aria-label="우선순위 높음">
                <Flag size={12} aria-hidden />
              </PriorityHighMark>
            )}
          </ChildCardLeft>
          <ChildCardRight>
            <IconButton type="button" onClick={() => onEdit(todo)} aria-label="할 일 편집">
              <PencilIcon size={14} />
            </IconButton>
            <IconButton
              type="button"
              $variant="danger"
              onClick={() => setIsDeleteOpen(true)}
              aria-label="할 일 삭제"
            >
              <TrashIcon size={14} />
            </IconButton>
          </ChildCardRight>
        </ChildCardContainer>
        {isStatusOpen && (
          <InlineStatusRow>
            {(["todo", "doing", "done"] as Status[]).map((status) => (
              <StatusPill
                type="button"
                key={status}
                $status={status}
                $isActive={status === todo.status}
                onClick={() => handleStatusChange(status)}
              >
                <ChildCardStatusDot $status={status} />
                {STATUS_LABELS[status]}
              </StatusPill>
            ))}
          </InlineStatusRow>
        )}
      </ChildCardWrapper>
    </>
  );
});

export default ChildTodoCard;
