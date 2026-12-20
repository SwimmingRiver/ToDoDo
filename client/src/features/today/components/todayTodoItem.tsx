import { Check, Link2, Trash2 } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { colors } from "@/styles/colors";
import type { Todo } from "@/features/todo/types";
import { RecurrenceBadge, extractLinks } from "@/shared";
import { getDaysLeft, getDueBadgeLabel, getDueLabel, getUrgency } from "@/shared/utils/due";
import useMinuteNow from "@/shared/hooks/useMinuteNow";
import { getPeriodProgress } from "@/shared/utils/dateRange";
import { toDateKey } from "@/shared/utils/date";
import { formatDueTime } from "@/shared/utils/formatToday";
import PeriodBadge from "./periodBadge";
import {
  Row,
  Checkbox,
  Content,
  TitleRow,
  Title,
  DescriptionRow,
  LinkIndicator,
  Description,
  TimeLabel,
  OverdueBadge,
  DueSoonBadge,
  DeleteButton,
} from "./todayTodoItem.styles";

interface TodayTodoItemProps {
  todo: Todo;
  onToggleDone: (todo: Todo) => void;
  /** 기간(startAt~dueAt) 진행률 배지("n/총일 일차") 계산 기준 날짜(로컬 yyyy-MM-dd). 기본값: 오늘. */
  selectedDate?: string;
  /** 기본값: 기존처럼 navigate(`/todo/${todo.id}`). 상세 라우트가 없는 컨텍스트(게스트 등)에서 오버라이드용. */
  onItemClick?: (todo: Todo) => void;
  /** 전달된 경우에만 우측 삭제 아이콘(44px 터치 타겟) 노출. 기존 호출부는 미전달 → 기존 동작 100% 유지. */
  onDelete?: (todo: Todo) => void;
  /** 전달되면 우측 마감 배지/시각 대신 이 문구를 조용한 톤으로 표시한다(놓친 일의 "어제" 등). */
  trailingLabel?: string;
  /** 행 오른쪽(시각 라벨 뒤)에 붙는 보조 액션. Content 바깥 형제라 행 클릭(상세 이동)과 겹치지 않는다. */
  trailingAction?: ReactNode;
}

const TodayTodoItem = ({
  todo,
  onToggleDone,
  selectedDate,
  onItemClick,
  onDelete,
  trailingLabel,
  trailingAction,
}: TodayTodoItemProps) => {
  const navigate = useNavigate();
  const isDone = todo.status === "done";
  const dateKey = selectedDate ?? toDateKey(new Date());
  const now = useMinuteNow();
  const daysLeft = todo.dueAt ? getDaysLeft(todo.dueAt, now) : null;
  const urgency = daysLeft !== null ? getUrgency(daysLeft) : "normal";
  const dueTime = todo.dueAt ? formatDueTime(todo.dueAt) : null;
  const periodProgress = !isDone ? getPeriodProgress(dateKey, todo) : null;
  // 기간 항목의 마지막 날(=마감일 당일)에는 기존처럼 시각(dueTime)을, 그 이전
  // 진행 중인 날에는 "며칠 남았는지"가 더 유효한 정보이므로 D-n 텍스트를 보여준다.
  // 단일 마감일 항목(periodProgress === null)은 항상 마지막 날 취급.
  const isLastDayOfPeriod = periodProgress
    ? periodProgress.dayIndex === periodProgress.totalDays
    : true;

  const handleItemClick = () =>
    onItemClick ? onItemClick(todo) : navigate(`/todo/${todo.id}`);

  // 목록의 모든 행마다 스캔이 돌므로 description이 바뀔 때만 다시 계산한다.
  const hasLinks = useMemo(
    () => extractLinks(todo.description).length > 0,
    [todo.description]
  );

  return (
    <Row>
      <Checkbox
        role="checkbox"
        aria-checked={isDone}
        aria-label={`${todo.title} 완료 처리`}
        $isDone={isDone}
        $urgency={isDone ? "none" : urgency === "normal" ? "none" : urgency}
        onClick={(e) => {
          e.stopPropagation();
          onToggleDone(todo);
        }}
      >
        {isDone && <Check size={12} color={colors.brand.onStrong} />}
      </Checkbox>
      <Content onClick={handleItemClick}>
        <TitleRow>
          {periodProgress && (
            <PeriodBadge
              dayIndex={periodProgress.dayIndex}
              totalDays={periodProgress.totalDays}
            />
          )}
          <Title $isDone={isDone}>{todo.title}</Title>
          {todo.recurrenceId != null && <RecurrenceBadge compact />}
        </TitleRow>
        {todo.description && (
          <DescriptionRow>
            {hasLinks && (
              // span의 암묵 role은 generic이라 aria-label이 무시된다.
              // role="img"를 줘야 스크린리더가 라벨을 읽는다.
              <LinkIndicator role="img" aria-label="링크 포함">
                <Link2 size={11} />
              </LinkIndicator>
            )}
            <Description>{todo.description}</Description>
          </DescriptionRow>
        )}
      </Content>
      {trailingLabel && <TimeLabel>{trailingLabel}</TimeLabel>}
      {/* 놓친 일은 상대 날짜가 이미 있으므로 빨간 "N일 지남" 배지와 겹치지 않게 뺀다. */}
      {!trailingLabel && !isDone && daysLeft !== null && urgency === "danger" && (
        <OverdueBadge>{getDueLabel(todo.dueAt!, now)}</OverdueBadge>
      )}
      {!trailingLabel && !isDone && daysLeft !== null && urgency === "soon" && (
        <DueSoonBadge>{getDueLabel(todo.dueAt!, now)}</DueSoonBadge>
      )}
      {!trailingLabel && !isDone && urgency === "normal" && (
        <>
          {isLastDayOfPeriod
            ? dueTime && <TimeLabel>{dueTime}</TimeLabel>
            : daysLeft !== null && <TimeLabel>{getDueBadgeLabel(daysLeft)}</TimeLabel>}
        </>
      )}
      {trailingAction}
      {onDelete && (
        <DeleteButton
          type="button"
          aria-label={`${todo.title} 삭제`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(todo);
          }}
        >
          <Trash2 size={16} />
        </DeleteButton>
      )}
    </Row>
  );
};

export default TodayTodoItem;
