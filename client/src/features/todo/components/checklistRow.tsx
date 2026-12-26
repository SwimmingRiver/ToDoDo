import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal, Circle, Loader, CheckCircle } from "lucide-react";
import type { Todo } from "../types";
import type { ProjectCardData } from "../utils/projectUtils";
import { RecurrenceBadge, RecurrenceMissedBadge, useToast } from "@/shared";
import BottomSheet from "@/shared/ui/bottomSheet/bottomSheet";
import type { BottomSheetOption } from "@/shared/ui/bottomSheet/bottomSheet";
import { statusColors, type Status } from "@/styles/statusColors";
import { useUpdateTodo } from "../hooks";
import { getDaysLeft, getMissedBaseDate, isPastDateTodo } from "@/shared/utils/due";
import { formatDueTime } from "@/shared/utils/formatToday";
import {
  RowItem,
  RowLine,
  StatusRing,
  RingButton,
  TitleButton,
  Meta,
  PriorityMark,
  DateText,
  ProgressToggle,
  MenuWrap,
  MoreButton,
  Menu,
  MenuItem,
  ChildList,
  ActionSlot,
} from "./checklistRow.styles";

const STATUS_LABELS: Record<Todo["status"], string> = {
  todo: "시작 전",
  doing: "진행 중",
  done: "완료",
};

/**
 * 날짜·시각 메타. 지난 건 "어제/N일 지남", 오늘은 시각(없으면 "오늘"), 그 외 "M월 D일 시각".
 * 완료한 할 일은 날짜 문구를 숨긴다(옛 카드가 완료 시 마감 문구를 뺀 것과 같다).
 * missed(빨간 표시)와 "지남" 문구는 같은 기준(dueAt ?? startAt)으로 정한다.
 */
function formatDateMeta(todo: Todo, now: Date): { text: string; missed: boolean } | null {
  if (todo.status === "done") return null;
  const base = getMissedBaseDate(todo);
  if (!base) return null;
  const daysLeft = getDaysLeft(base, now);
  if (daysLeft < 0) {
    return { text: daysLeft === -1 ? "어제" : `${-daysLeft}일 지남`, missed: isPastDateTodo(todo, now) };
  }
  const time = formatDueTime(base);
  if (daysLeft === 0) return { text: time ?? "오늘", missed: false };
  if (daysLeft === 1) return { text: time ? `내일 ${time}` : "내일", missed: false };
  const d = new Date(base);
  const date = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return { text: time ? `${date} ${time}` : date, missed: false };
}

const STATUS_OPTIONS: BottomSheetOption<Status>[] = [
  { value: "todo", label: "할 일", icon: <Circle size={18} color={statusColors.todo.main} /> },
  { value: "doing", label: "진행 중", icon: <Loader size={18} color={statusColors.doing.main} /> },
  { value: "done", label: "완료", icon: <CheckCircle size={18} color={statusColors.done.main} /> },
];

/** 상태 링을 누르면 상태 선택 시트가 열린다(옛 ProjectCard·ChildTodoCard와 같은 mutation·토스트). */
const StatusRingButton = ({
  todo,
  size,
  overdue,
}: {
  todo: Todo;
  size: number;
  overdue?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const updateTodo = useUpdateTodo();
  const toast = useToast();

  const handleSelect = (status: Status) => {
    updateTodo.mutate(
      { ...todo, status },
      {
        onSuccess: () => toast.success("상태 변경", `"${todo.title}" 상태가 변경됐어요`),
        onError: () => toast.error("변경 실패", "상태 변경 중 오류가 생겼어요"),
      },
    );
    setOpen(false);
  };

  return (
    <>
      <RingButton
        type="button"
        aria-label={`상태 변경, 지금: ${STATUS_LABELS[todo.status]}`}
        onClick={() => setOpen(true)}
      >
        <StatusRing $status={todo.status} $overdue={overdue} $size={size} aria-hidden="true" />
      </RingButton>
      <BottomSheet
        isOpen={open}
        onClose={() => setOpen(false)}
        title="상태 변경"
        options={STATUS_OPTIONS}
        selectedValue={todo.status}
        onSelect={handleSelect}
      />
    </>
  );
};

interface RowMenuProps {
  todo: Todo;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
  onAddChild?: (parentId: string) => void;
}

/** 수정·하위 할 일 추가·삭제를 모은 더보기 메뉴. 밖을 누르거나 Esc로 닫는다. */
const RowMenu = ({ todo, onEdit, onDelete, onAddChild }: RowMenuProps) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };
  const isRecurring = todo.recurrence != null;

  return (
    <MenuWrap ref={wrapRef}>
      <MoreButton
        type="button"
        aria-label={`${todo.title} 메뉴`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </MoreButton>
      {open && (
        <Menu role="menu">
          <MenuItem type="button" role="menuitem" onClick={() => run(() => onEdit(todo))}>
            수정
          </MenuItem>
          {onAddChild && (
            <MenuItem
              type="button"
              role="menuitem"
              aria-disabled={isRecurring}
              title={isRecurring ? "반복 할 일에는 하위 할 일을 추가할 수 없어요" : undefined}
              onClick={() => {
                if (isRecurring) return;
                run(() => onAddChild(todo.id));
              }}
            >
              하위 할 일 추가
            </MenuItem>
          )}
          <MenuItem
            type="button"
            role="menuitem"
            $danger
            onClick={() => run(() => onDelete(todo.id))}
          >
            삭제
          </MenuItem>
        </Menu>
      )}
    </MenuWrap>
  );
};

export interface ChecklistRowProps {
  data: ProjectCardData;
  isExpanded: boolean;
  onOpen: (todo: Todo) => void;
  onToggleExpand: (id: string) => void;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
  onAddChild: (parentId: string) => void;
  /** 검색·필터 중일 때 걸린 하위 id. 주어지면 여기에 없는 하위는 흐리게 보여준다. */
  highlightedChildIds?: ReadonlySet<string>;
  /** 행 오른쪽에 붙는 동작 자리(예: 오늘로 옮기기). */
  rowAction?: (todo: Todo) => ReactNode;
}

const ChecklistRow = memo(
  ({
    data,
    isExpanded,
    onOpen,
    onToggleExpand,
    onEdit,
    onDelete,
    onAddChild,
    highlightedChildIds,
    rowAction,
  }: ChecklistRowProps) => {
    const { todo, childTodos, overdueInfo, recurringMissedCount } = data;
    const now = new Date();
    const dateMeta = formatDateMeta(todo, now);
    // 부모 자신은 안 지났는데 하위가 지나서 링이 빨간 경우, 이유를 짧게 알려 준다.
    const childOnlyOverdue =
      overdueInfo.isOverdue && todo.status !== "done" && !dateMeta?.missed;
    const ringOverdue = overdueInfo.isOverdue && todo.status !== "done";
    const doneChildren = childTodos.filter((c) => c.status === "done").length;
    const action = rowAction?.(todo);

    return (
      <RowItem>
        <RowLine>
          <StatusRingButton todo={todo} size={22} overdue={ringOverdue} />
          <TitleButton type="button" $done={todo.status === "done"} onClick={() => onOpen(todo)}>
            {todo.title}
          </TitleButton>
          <Meta>
            {todo.priority === "high" && (
              <PriorityMark role="img" aria-label="우선순위 높음">
                !
              </PriorityMark>
            )}
            {todo.recurrenceId != null && <RecurrenceBadge />}
            {todo.recurrenceId != null && <RecurrenceMissedBadge count={recurringMissedCount} />}
            {childOnlyOverdue && <DateText $overdue>하위 지남</DateText>}
            {dateMeta && <DateText $overdue={dateMeta.missed}>{dateMeta.text}</DateText>}
            {childTodos.length > 0 && (
              <ProgressToggle
                type="button"
                aria-expanded={isExpanded}
                aria-label={isExpanded ? "하위 할 일 접기" : "하위 할 일 펼치기"}
                onClick={() => onToggleExpand(todo.id)}
              >
                {doneChildren}/{childTodos.length}
                {isExpanded ? (
                  <ChevronDown size={14} aria-hidden="true" />
                ) : (
                  <ChevronRight size={14} aria-hidden="true" />
                )}
              </ProgressToggle>
            )}
          </Meta>
          {action && <ActionSlot>{action}</ActionSlot>}
          <RowMenu todo={todo} onEdit={onEdit} onDelete={onDelete} onAddChild={onAddChild} />
        </RowLine>
        {isExpanded && childTodos.length > 0 && (
          <ChildList aria-label="하위 할 일">
            {childTodos.map((child) => {
              const dimmed =
                highlightedChildIds !== undefined && !highlightedChildIds.has(child.id);
              const childDate = formatDateMeta(child, now);
              return (
                <RowItem key={child.id} data-dimmed={dimmed || undefined}>
                  <RowLine $child>
                    <StatusRingButton todo={child} size={18} />
                    <TitleButton
                      type="button"
                      $done={child.status === "done"}
                      onClick={() => onOpen(child)}
                    >
                      {child.title}
                    </TitleButton>
                    <Meta>
                      {child.priority === "high" && (
                        <PriorityMark role="img" aria-label="우선순위 높음">
                          !
                        </PriorityMark>
                      )}
                      {childDate && <DateText $overdue={childDate.missed}>{childDate.text}</DateText>}
                    </Meta>
                    <RowMenu todo={child} onEdit={onEdit} onDelete={onDelete} />
                  </RowLine>
                </RowItem>
              );
            })}
          </ChildList>
        )}
      </RowItem>
    );
  },
);

export default ChecklistRow;
