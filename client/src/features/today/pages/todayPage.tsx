import { useState, useCallback } from "react";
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
import TodayTodoItem from "../components/todayTodoItem";
import { TodayContainer, TodayBody, List, Fab } from "./todayPage.styles";

const TodayPage = () => {
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [windowStart, setWindowStart] = useState(() => toDateKey(new Date()));
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAddSubmitting, setIsAddSubmitting] = useState(false);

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

  const hasTodos = inProgressTodos.length > 0 || doneTodos.length > 0;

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

      <TodayBody>
        {isLoading && <TodayItemSkeleton />}

        {!isLoading && isError && (
          <EmptyState
            icon={Sun}
            title="할 일을 불러오지 못했습니다"
            description="잠시 후 다시 시도해주세요"
            actionLabel="다시 시도"
            onAction={() => getTodos.refetch()}
          />
        )}

        {!isLoading && !isError && !hasTodos && (
          <EmptyState
            icon={Sun}
            title="오늘 할 일이 없습니다"
            description="여유로운 하루네요. 새로운 할 일을 추가해보세요"
          />
        )}

        {!isLoading && !isError && hasTodos && (
          <>
            {inProgressTodos.length > 0 && (
              <TodaySection title="남은 일">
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
        isOpen={isAddOpen}
        setIsOpen={setIsAddOpen}
        disabled={isAddSubmitting}
        children={
          <TodoForm
            initialDueAt={`${selectedDate}T00:00`}
            onClose={() => setIsAddOpen(false)}
            onSubmittingChange={setIsAddSubmitting}
          />
        }
      />
    </TodayContainer>
  );
};

export default TodayPage;
