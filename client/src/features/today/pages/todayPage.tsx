import { useState, useCallback, useEffect, useRef } from "react";
import { Sun, Plus } from "lucide-react";
import { useTodayTodos } from "../hooks/useTodayTodos";
import { useGetTodos } from "@/features/todo/hooks";
import { formatTodayLabel } from "@/shared/utils/formatToday";
import { toDateKey, parseLocalDateOnly } from "@/shared/utils/date";
import { EmptyState, TodayItemSkeleton, Modal } from "@/shared";
import TodoForm from "@/features/todo/components/todoForm/todoForm";
import WeekStrip from "../components/weekStrip";
import DailyProgress from "../components/dailyProgress";
import TodaySection from "../components/todaySection";
import MissedSection from "../components/missedSection";
import QuickAddInput from "../components/quickAddInput";
import TodayTodoItem from "../components/todayTodoItem";
import { TodayContainer, TodayBody, List, Fab } from "./todayPage.styles";

const TodayPage = () => {
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [windowStart, setWindowStart] = useState(() => toDateKey(new Date()));
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAddSubmitting, setIsAddSubmitting] = useState(false);

  // 마지막으로 확인한 오늘 키. 화면을 연 채 자정을 넘기면 "오늘"을 보던 사용자를
  // 새 오늘로 옮기기 위한 기준이다.
  const lastTodayKeyRef = useRef(selectedDate);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  useEffect(() => {
    const syncToToday = () => {
      if (document.visibilityState === "hidden") return;
      const todayKey = toDateKey(new Date());
      const previousToday = lastTodayKeyRef.current;
      if (todayKey === previousToday) return;
      lastTodayKeyRef.current = todayKey;
      // 다른 날짜를 골라 둔 경우는 사용자의 선택이므로 건드리지 않는다.
      if (selectedDateRef.current === previousToday) {
        setSelectedDate(todayKey);
        setWindowStart(todayKey);
      }
    };
    document.addEventListener("visibilitychange", syncToToday);
    window.addEventListener("focus", syncToToday);
    return () => {
      document.removeEventListener("visibilitychange", syncToToday);
      window.removeEventListener("focus", syncToToday);
    };
  }, []);

  const shiftWindow = useCallback((days: number) => {
    setWindowStart((prev) => {
      const d = parseLocalDateOnly(prev);
      d.setDate(d.getDate() + days);
      return toDateKey(d);
    });
  }, []);

  const handleGoToToday = useCallback(() => {
    const today = toDateKey(new Date());
    setWindowStart(today);
    setSelectedDate(today);
  }, []);

  const {
    dateKind,
    missedTodos,
    inProgressTodos,
    doneTodos,
    doneCount,
    totalCount,
    markers,
    isLoading,
    isError,
    toggleDone,
  } = useTodayTodos(selectedDate, windowStart);
  const getTodos = useGetTodos();

  const hasTodos =
    missedTodos.length > 0 || inProgressTodos.length > 0 || doneTodos.length > 0;

  return (
    <TodayContainer>
      <WeekStrip
        selectedDate={selectedDate}
        windowStart={windowStart}
        markers={markers}
        onSelectDate={setSelectedDate}
        onShiftLeft={() => shiftWindow(-7)}
        onShiftRight={() => shiftWindow(7)}
        onGoToToday={handleGoToToday}
      />
      <DailyProgress
        dateLabel={formatTodayLabel(selectedDate)}
        doneCount={doneCount}
        totalCount={totalCount}
      />
      {dateKind !== "past" && <QuickAddInput dateKey={selectedDate} />}

      <TodayBody>
        {isLoading && <TodayItemSkeleton />}

        {!isLoading && isError && (
          <EmptyState
            icon={Sun}
            title="할 일을 불러오지 못했어요"
            description="잠시 후 다시 시도해주세요"
            actionLabel="다시 시도"
            onAction={() => getTodos.refetch()}
          />
        )}

        {!isLoading && !isError && !hasTodos && (
          <EmptyState
            icon={Sun}
            title="오늘 할 일이 없어요"
            description="여유로운 하루네요. 새로운 할 일을 추가해보세요"
          />
        )}

        {!isLoading && !isError && hasTodos && (
          <>
            <MissedSection
              todos={missedTodos}
              selectedDate={selectedDate}
              onToggleDone={toggleDone}
            />

            {inProgressTodos.length > 0 && (
              // 지난 날짜에서는 "남은"이 어색하므로 "못 한 일"로 부른다.
              <TodaySection title={dateKind === "past" ? "못 한 일" : "남은 일"}>
                <List>
                  {inProgressTodos.map((todo) => (
                    <TodayTodoItem
                      key={todo.id}
                      todo={todo}
                      selectedDate={selectedDate}
                      onToggleDone={toggleDone}
                    />
                  ))}
                </List>
              </TodaySection>
            )}

            {doneTodos.length > 0 && (
              <TodaySection title="완료">
                <List>
                  {doneTodos.map((todo) => (
                    <TodayTodoItem
                      key={todo.id}
                      todo={todo}
                      selectedDate={selectedDate}
                      onToggleDone={toggleDone}
                    />
                  ))}
                </List>
              </TodaySection>
            )}
          </>
        )}
      </TodayBody>

      <Fab onClick={() => setIsAddOpen(true)}>
        <Plus size={16} aria-hidden="true" />
        할 일 추가
      </Fab>

      <Modal
        title="할 일 추가"
        isOpen={isAddOpen}
        setIsOpen={setIsAddOpen}
        disabled={isAddSubmitting}
        submitLabel="추가"
        children={
          <TodoForm
            // 마감일을 미리 채우면 00:00 마감이 되어 곧바로 놓친 일로 보이므로 시작일만 채운다.
            initialStartDate={selectedDate}
            onClose={() => setIsAddOpen(false)}
            onSubmittingChange={setIsAddSubmitting}
          />
        }
      />
    </TodayContainer>
  );
};

export default TodayPage;
