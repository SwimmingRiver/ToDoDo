import { useMemo, useRef, useState } from "react";
import { PanResponder, ScrollView, StyleSheet, View } from "react-native";
import { useIsLargeText } from "../../hooks/useIsLargeText";
import { isHorizontalMove, swipeDirection } from "../swipe";
import { getWeekDateKeys } from "../weekRange";
import type { WeekDayItem } from "../weekDayItems";
import { WeekDayRow } from "./WeekDayRow";

interface WeekRowsViewProps {
  weekStartKey: string;
  itemsByDate: Record<string, WeekDayItem[]>;
  todayKey: string;
  selectedDate: string | null;
  onPressDate: (dateKey: string) => void;
  onSwipeWeek: (delta: -1 | 1) => void;
}

const EMPTY: WeekDayItem[] = [];

/**
 * 주간 보기 본문: 일~토 7줄이 남은 높이를 균등하게 채운다. 가로로 밀면 주를 넘긴다
 * (RN 내장 PanResponder — 짧거나 세로가 더 큰 움직임은 가로채지 않아 줄 탭은 그대로 동작).
 * 큰 글자에서는 줄이 최소 높이를 지켜 7줄이 화면을 넘을 수 있으므로 세로로 스크롤한다.
 */
export const WeekRowsView = ({
  weekStartKey,
  itemsByDate,
  todayKey,
  selectedDate,
  onPressDate,
  onSwipeWeek,
}: WeekRowsViewProps) => {
  const dateKeys = useMemo(() => getWeekDateKeys(weekStartKey), [weekStartKey]);
  // PanResponder는 한 번만 만들므로 최신 콜백은 ref로 읽는다.
  const onSwipeRef = useRef(onSwipeWeek);
  onSwipeRef.current = onSwipeWeek;
  // 큰 글자에서만 세로로 스크롤되므로, 그때만 밀기를 일찍 가로채고 미는 동안 스크롤을 멈춘다.
  const isLargeText = useIsLargeText();
  const isLargeTextRef = useRef(isLargeText);
  isLargeTextRef.current = isLargeText;
  const [isSwiping, setIsSwiping] = useState(false);
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          isLargeTextRef.current
            ? isHorizontalMove(gesture.dx, gesture.dy)
            : swipeDirection(gesture.dx, gesture.dy) !== 0,
        onPanResponderGrant: () => setIsSwiping(true),
        onPanResponderTerminate: () => setIsSwiping(false),
        onPanResponderRelease: (_, gesture) => {
          setIsSwiping(false);
          const direction = swipeDirection(gesture.dx, gesture.dy);
          if (direction !== 0) onSwipeRef.current(direction);
        },
      }),
    [],
  );

  const rows = dateKeys.map((dateKey) => (
    <WeekDayRow
      key={dateKey}
      dateKey={dateKey}
      items={itemsByDate[dateKey] ?? EMPTY}
      isToday={dateKey === todayKey}
      isSelected={dateKey === selectedDate}
      onPress={onPressDate}
    />
  ));

  return (
    <View style={styles.body} {...panResponder.panHandlers}>
      {isLargeText ? (
        <ScrollView
          testID="week-rows-scroll"
          contentContainerStyle={styles.scrollContent}
          alwaysBounceVertical={false}
          scrollEnabled={!isSwiping}
        >
          {rows}
        </ScrollView>
      ) : (
        rows
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1 },
  scrollContent: { flexGrow: 1 },
});
