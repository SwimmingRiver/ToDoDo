import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, MoreHorizontal } from "lucide-react";
import type { Todo } from "../types";
import type { ProjectCardData } from "../utils/projectUtils";
import { RecurrenceBadge, RecurrenceMissedBadge, useToast } from "@/shared";
import BottomSheet from "@/shared/ui/bottomSheet/bottomSheet";
import type { BottomSheetOption } from "@/shared/ui/bottomSheet/bottomSheet";
import type { Status } from "@/styles/statusColors";
import { ALL_STATUSES, statusMeta } from "@/styles/statusMeta";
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

const STATUS_OPTIONS: BottomSheetOption<Status>[] = ALL_STATUSES.map((value) => ({
  value,
  ...statusMeta[value],
}));

/** 한 번 눌러 완료하는 원. 완료한 할 일은 시작 전으로 되돌린다. "진행 중"은 더보기 메뉴의 "상태 변경"에서 고른다. */
const StatusRingButton = ({
  todo,
  overdue,
  onToggleDone,
}: {
  todo: Todo;
  overdue?: boolean;
  onToggleDone: (todo: Todo) => void;
}) => (
  <RingButton
    type="button"
    role="checkbox"
    aria-checked={todo.status === "done"}
    aria-label={`${todo.title} 완료 처리${todo.status === "doing" ? ", 지금: 진행 중" : ""}`}
    onClick={() => onToggleDone(todo)}
  >
    <StatusRing $status={todo.status} $overdue={overdue} aria-hidden="true" />
  </RingButton>
);

interface RowMenuProps {
  todo: Todo;
  onEdit: (todo: Todo) => void;
  onDelete: (id: string) => void;
  onAddChild?: (parentId: string) => void;
  onStatusOpen: () => void;
}

/** 수정·상태 변경·하위 할 일 추가·삭제를 모은 더보기 메뉴. 밖을 누르거나 Esc로 닫는다. */
const RowMenu = ({ todo, onEdit, onDelete, onAddChild, onStatusOpen }: RowMenuProps) => {
  const [open, setOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const updateTodo = useUpdateTodo({ statusOnly: true });
  const toast = useToast();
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

  const handleStatusSelect = (status: Status) => {
    updateTodo.mutate(
      { ...todo, status },
      {
        onSuccess: () => toast.success("상태 변경", `"${todo.title}" 상태가 변경됐어요`),
        onError: () => toast.error("변경 실패", "상태 변경 중 오류가 생겼어요"),
      },
    );
    setStatusOpen(false);
  };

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
          <MenuItem
            type="button"
            role="menuitem"
            onClick={() =>
              run(() => {
                // 완료 토스트가 시트의 선택지를 가리지 않게 먼저 닫는다.
                onStatusOpen();
                setStatusOpen(true);
              })
            }
          >
            상태 변경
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
      <BottomSheet
        isOpen={statusOpen}
        onClose={() => setStatusOpen(false)}
        title="상태 변경"
        options={STATUS_OPTIONS}
        selectedValue={todo.status}
        onSelect={handleStatusSelect}
      />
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
  onToggleDone: (todo: Todo) => void;
  /** 행 메뉴에서 상태 변경 시트를 열 때 부른다. */
  onStatusOpen: () => void;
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
    onToggleDone,
    onStatusOpen,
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
          <StatusRingButton todo={todo} overdue={ringOverdue} onToggleDone={onToggleDone} />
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
          <RowMenu
            todo={todo}
            onEdit={onEdit}
            onDelete={onDelete}
            onAddChild={onAddChild}
            onStatusOpen={onStatusOpen}
          />
        </RowLine>
        {isExpanded && childTodos.length > 0 && (
          <ChildList aria-label="하위 할 일">
            {childTodos.map((child) => {
              const dimmed =
                highlightedChildIds !== undefined && !highlightedChildIds.has(child.id);
              const childDate = formatDateMeta(child, now);
              return (
                <RowItem key={child.id} data-dimmed={dimmed || undefined}>
                  <RowLine>
                    <StatusRingButton todo={child} onToggleDone={onToggleDone} />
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
                    <RowMenu
                      todo={child}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onStatusOpen={onStatusOpen}
                    />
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
