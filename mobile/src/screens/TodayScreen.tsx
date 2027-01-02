import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Sun, Plus, AlertCircle } from "lucide-react-native";
import type { Todo } from "@tododo/core";
import type { TodayStackParamList } from "../navigation/types";
import { useTodayTodos } from "../hooks/useTodayTodos";
import { useMoveTodosToToday } from "../hooks/useMoveTodosToToday";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { WeekStrip } from "../shared/ui/weekStrip/WeekStrip";
import { DailyProgress } from "../shared/ui/dailyProgress/DailyProgress";
import { TodayTodoItem } from "../shared/ui/todayTodoItem/TodayTodoItem";
import { EmptyState } from "../shared/ui/emptyState/EmptyState";
import { NoticeBar } from "../shared/ui/noticeBar/NoticeBar";
import { FOOTER_BUTTON_HEIGHT, useToastBottomOffset } from "../shared/ui/toast/ToastProvider";
import { ListSkeleton } from "../shared/ui/skeleton/ListSkeleton";
import { QuickAddInput } from "../shared/ui/quickAddInput/QuickAddInput";
import { getMissedLabel } from "../shared/utils/due";
import { formatTodayLabel } from "../shared/utils/formatToday";
import { toDateKey, parseLocalDateOnly } from "../shared/utils/dateRange";
import { colors } from "../theme/colors";
import { spacing } from "../theme/spacing";
import { Text } from "../shared/ui/text/Text";

/** 한 번에 보여줄 최대 개수. 밀린 일이 많아도 오늘 할 일이 화면 아래로 밀려나지 않게 접는다. */
const MISSED_VISIBLE_LIMIT = 5;

export const TodayScreen = () => {
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [windowStart, setWindowStart] = useState(() => toDateKey(new Date()));
  const [missedExpanded, setMissedExpanded] = useState(false);
  const navigation = useNavigation<NativeStackNavigationProp<TodayStackParamList>>();

  // 마지막으로 확인한 오늘 키. 앱을 연 채 자정을 넘기면 "오늘"을 보던 사용자를
  // 새 오늘로 옮기기 위한 기준이다(리스너 안 stale closure를 피하려 ref로 둔다).
  const lastTodayKeyRef = useRef(selectedDate);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const todayKey = toDateKey(new Date());
      const previousToday = lastTodayKeyRef.current;
      if (todayKey === previousToday) return;
      lastTodayKeyRef.current = todayKey;
      // 다른 날짜를 골라 둔 경우는 사용자의 선택이므로 건드리지 않는다.
      if (selectedDateRef.current === previousToday) {
        setSelectedDate(todayKey);
        setWindowStart(todayKey);
      }
    });
    return () => subscription.remove();
  }, []);

  const shiftWindow = (days: number) => {
    setWindowStart((prev) => {
      const d = parseLocalDateOnly(prev);
      d.setDate(d.getDate() + days);
      return toDateKey(d);
    });
  };

  const handleGoToToday = () => {
    const today = toDateKey(new Date());
    setWindowStart(today);
    setSelectedDate(today);
  };

  const { dateKind, missedTodos, inProgressTodos, doneTodos, doneCount, totalCount, markers, isLoading, isError, refetch, toggleDone } =
    useTodayTodos(selectedDate, windowStart);
  const { move, isPending: isMoving, notice } = useMoveTodosToToday();
  const { refreshing, onRefresh } = usePullToRefresh(refetch);

  // 토스트는 이 안내와 같은 자리에 뜬다. "실행 취소"를 가리지 않게 안내 높이만큼 올려 둔다.
  // 큰 글자에서 버튼이 기본 높이보다 커진 만큼도 더한다.
  const [noticeHeight, setNoticeHeight] = useState(0);
  const [footerExtra, setFooterExtra] = useState(0);
  useToastBottomOffset((notice !== null ? noticeHeight : 0) + footerExtra);

  const handleOpenDetail = (todo: Todo) => navigation.navigate("TodoDetail", { id: todo.id });
  const handleAdd = () => {
    // parseLocalDateOnly는 이미 로컬 자정(00:00:00) Date를 반환하므로 그대로 UTC ISO로 변환한다.
    // 마감일까지 채우면 00:00 마감이 되어 곧바로 놓친 일로 보이므로 시작일만 채운다.
    navigation.navigate("TodoForm", { startAt: parseLocalDateOnly(selectedDate).toISOString() });
  };

  const hasTodos = missedTodos.length > 0 || inProgressTodos.length > 0 || doneTodos.length > 0;

  return (
    <SafeAreaView style={styles.screen} edges={[]}>
      <WeekStrip
        selectedDate={selectedDate}
        windowStart={windowStart}
        markers={markers}
        onSelectDate={setSelectedDate}
        onShiftLeft={() => shiftWindow(-7)}
        onShiftRight={() => shiftWindow(7)}
        onGoToToday={handleGoToToday}
      />
      <DailyProgress dateLabel={formatTodayLabel(selectedDate)} doneCount={doneCount} totalCount={totalCount} />

      {dateKind !== "past" && <QuickAddInput dateKey={selectedDate} />}

      {isLoading ? (
        <ListSkeleton />
      ) : isError ? (
        <EmptyState
          icon={AlertCircle}
          title="할 일을 불러오지 못했어요"
          description="네트워크 연결을 확인하고 다시 시도해주세요"
          actionLabel="다시 시도"
          onAction={() => void refetch()}
        />
      ) : (
        // 연속 입력 중에도 행·체크박스 탭이 먹고(handled), 스크롤하면 키보드가 닫히게 한다.
        <ScrollView
          testID="today-list"
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* 빈 상태도 스크롤 안에 둬야 당겨서 새로고침할 수 있다. */}
          {!hasTodos && (
            <EmptyState
              icon={Sun}
              title="오늘 할 일이 없어요"
              description="여유로운 하루네요. 새로운 할 일을 추가해보세요"
            />
          )}
          {missedTodos.length > 0 && (
            <View style={styles.section}>
              <View style={styles.missedHeader}>
                <Text style={[styles.sectionTitle, styles.missedTitle]}>놓친 일</Text>
                <Pressable
                  onPress={() => void move(missedTodos)}
                  disabled={isMoving}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isMoving }}
                  style={styles.moveButton}
                >
                  {/* 접혀서 안 보이는 항목까지 옮기므로, 그때는 전체 개수를 밝힌다. */}
                  <Text style={[styles.moveText, isMoving && styles.moveTextDisabled]}>
                    {!missedExpanded && missedTodos.length > MISSED_VISIBLE_LIMIT ? `${missedTodos.length}개 ` : ""}
                    모두 오늘로 옮기기
                  </Text>
                </Pressable>
              </View>
              <View>
                {(missedExpanded ? missedTodos : missedTodos.slice(0, MISSED_VISIBLE_LIMIT)).map((todo, index, shown) => (
                  <TodayTodoItem
                    key={todo.id}
                    todo={todo}
                    selectedDate={selectedDate}
                    onToggleDone={toggleDone}
                    onPress={handleOpenDetail}
                    isLast={index === shown.length - 1}
                    trailingLabel={getMissedLabel(todo)}
                    trailingAction={
                      <Pressable
                        onPress={() => void move([todo])}
                        disabled={isMoving}
                        accessibilityRole="button"
                        accessibilityLabel={`${todo.title} 오늘로 옮기기`}
                        accessibilityState={{ disabled: isMoving }}
                        style={[styles.moveButton, styles.rowMoveButton]}
                      >
                        <Text style={[styles.moveText, isMoving && styles.moveTextDisabled]}>오늘로</Text>
                      </Pressable>
                    }
                  />
                ))}
              </View>
              {!missedExpanded && missedTodos.length > MISSED_VISIBLE_LIMIT && (
                <Pressable onPress={() => setMissedExpanded(true)} accessibilityRole="button" style={styles.moreButton}>
                  <Text style={styles.moreText}>{missedTodos.length - MISSED_VISIBLE_LIMIT}개 더 보기</Text>
                </Pressable>
              )}
            </View>
          )}
          {inProgressTodos.length > 0 && (
            <View style={styles.section}>
              {/* 지난 날짜에서는 "남은"이 어색하므로 "못 한 일"로 부른다. */}
              <Text style={styles.sectionTitle}>{dateKind === "past" ? "못 한 일" : "남은 일"}</Text>
              <View>
                {inProgressTodos.map((todo, index) => (
                  <TodayTodoItem
                    key={todo.id}
                    todo={todo}
                    selectedDate={selectedDate}
                    onToggleDone={toggleDone}
                    onPress={handleOpenDetail}
                    isLast={index === inProgressTodos.length - 1}
                  />
                ))}
              </View>
            </View>
          )}
          {doneTodos.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>완료</Text>
              <View>
                {doneTodos.map((todo, index) => (
                  <TodayTodoItem
                    key={todo.id}
                    todo={todo}
                    selectedDate={selectedDate}
                    onToggleDone={toggleDone}
                    onPress={handleOpenDetail}
                    isLast={index === doneTodos.length - 1}
                  />
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {notice && (
        <View testID="today-notice" onLayout={(event) => setNoticeHeight(event.nativeEvent.layout.height)}>
          <NoticeBar
            message={notice.message}
            actionLabel={notice.onUndo && "실행 취소"}
            onAction={notice.onUndo}
          />
        </View>
      )}

      <Pressable
        onPress={handleAdd}
        accessibilityRole="button"
        accessibilityLabel="할 일 추가"
        onLayout={(event) => setFooterExtra(Math.max(0, event.nativeEvent.layout.height - FOOTER_BUTTON_HEIGHT))}
        style={({ pressed }) => [styles.addButton, pressed && styles.addButtonPressed]}
      >
        <Plus size={16} color={colors.background.primary} />
        <Text style={styles.addButtonText}>할 일 추가</Text>
      </Pressable>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  // 웹 오늘 화면처럼 흰 바탕 위에 구분선 행을 놓는다(todaySection.styles.tsx: 섹션 padding
  // 12px 16px, 제목 12px/500/tertiary, 제목 아래 8px).
  screen: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  listContent: {
    flexGrow: 1,
    paddingVertical: spacing.xs,
  },
  section: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  sectionTitle: {
    marginBottom: 8,
    fontSize: 12,
    fontWeight: "500",
    color: colors.text.tertiary,
  },
  moreButton: {
    minHeight: 44,
    justifyContent: "center",
  },
  moreText: {
    fontSize: 13,
    color: colors.text.secondary,
  },
  missedHeader: {
    flexDirection: "row",
    // 큰 글자에서 버튼이 화면 밖으로 밀리지 않고 다음 줄로 내려가게 한다.
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // 옆 버튼(44pt)과 가운데를 맞추려고 아래 여백을 뺀다.
  missedTitle: {
    marginBottom: 0,
  },
  moveButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingLeft: 12,
  },
  // 행의 위아래 여백(12)을 되돌려, 누르는 높이는 44pt로 두면서 행이 커지지 않게 한다.
  rowMoveButton: {
    marginVertical: -12,
  },
  moveText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.brand.strong,
  },
  moveTextDisabled: {
    color: colors.text.secondary,
  },
  addButton: {
    minHeight: 48,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brand.strong,
    borderRadius: 10,
  },
  addButtonPressed: {
    backgroundColor: colors.brand.strongHover,
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.background.primary,
  },
});
