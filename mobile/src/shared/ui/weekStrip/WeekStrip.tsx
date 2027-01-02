import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { getStripDates, isSameLocalDay, toDateKey, type DayMarker } from "../../utils/dateRange";
import { colors } from "../../../theme/colors";
import { spacing, radius, MIN_TOUCH_TARGET } from "../../../theme/spacing";
import { FIXED_SLOT_MAX_FONT_SCALE } from "../../../theme/fontScale";
import { Text } from "../text/Text";

const WEEKDAY_SHORT_LABELS = ["일", "월", "화", "수", "목", "금", "토"];
const WEEKDAY_FULL_LABELS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];

/**
 * 날짜 칸은 화면 폭을 7등분한 고정 폭(최대 52)이라 글자가 끝없이 커지면 숫자끼리 붙고 칸을 넘친다.
 * 큰 글자 설정에서도 1.5배까지만 키운다(14pt 숫자 → 21pt). 날짜를 누르면 아래 목록이 바뀌므로
 * 여기서 읽지 못해도 정보를 잃지 않는다.
 */
export const WEEK_STRIP_MAX_FONT_SCALE = FIXED_SLOT_MAX_FONT_SCALE;

const MARKER_COLOR: Record<DayMarker, string | null> = {
  none: null,
  normal: colors.brand.fill,
  danger: colors.danger.main,
};

interface WeekStripProps {
  selectedDate: string;
  windowStart: string;
  markers: Record<string, DayMarker>;
  onSelectDate: (date: string) => void;
  onShiftLeft: () => void;
  onShiftRight: () => void;
  onGoToToday: () => void;
}

export const WeekStrip = ({
  selectedDate,
  windowStart,
  markers,
  onSelectDate,
  onShiftLeft,
  onShiftRight,
  onGoToToday,
}: WeekStripProps) => {
  const today = new Date();
  const stripDates = getStripDates(windowStart);
  const isTodayInStrip = stripDates.some((d) => isSameLocalDay(d, today));

  return (
    <View style={styles.container}>
      <Pressable onPress={onShiftLeft} accessibilityRole="button" accessibilityLabel="이전 날짜" hitSlop={13}>
        <ChevronLeft size={18} color={colors.text.secondary} />
      </Pressable>
      <View style={styles.days}>
        {stripDates.map((date) => {
          const dateKey = toDateKey(date);
          const isSelected = dateKey === selectedDate;
          const isToday = isSameLocalDay(date, today);
          const marker = markers[dateKey] ?? "none";
          const weekdayShort = WEEKDAY_SHORT_LABELS[date.getDay()];
          const weekdayFull = WEEKDAY_FULL_LABELS[date.getDay()];
          const dotColor = MARKER_COLOR[marker];

          return (
            <Pressable
              key={dateKey}
              onPress={() => onSelectDate(dateKey)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${date.getMonth() + 1}월 ${date.getDate()}일 ${weekdayFull}`}
              style={[styles.dayCell, isSelected && styles.dayCellSelected]}
            >
              <Text
                style={[styles.dayLabel, isSelected && styles.dayLabelSelected]}
                maxFontSizeMultiplier={WEEK_STRIP_MAX_FONT_SCALE}
              >
                {weekdayShort}
              </Text>
              {/* 선택 스타일을 마지막에 둬야 오늘이 선택됐을 때 글자가 선택 배경색에 묻히지 않는다 */}
              <Text
                style={[styles.dateLabel, isToday && styles.dateLabelToday, isSelected && styles.dateLabelSelected]}
                maxFontSizeMultiplier={WEEK_STRIP_MAX_FONT_SCALE}
              >
                {date.getDate()}
              </Text>
              <View style={[styles.dot, dotColor ? { backgroundColor: dotColor } : styles.dotHidden]} />
            </Pressable>
          );
        })}
      </View>
      <Pressable onPress={onShiftRight} accessibilityRole="button" accessibilityLabel="다음 날짜" hitSlop={13}>
        <ChevronRight size={18} color={colors.text.secondary} />
      </Pressable>
      {!isTodayInStrip && (
        <Pressable onPress={onGoToToday} accessibilityRole="button" accessibilityLabel="오늘로 이동" style={styles.todayChip}>
          <Text style={styles.todayChipText} maxFontSizeMultiplier={WEEK_STRIP_MAX_FONT_SCALE}>
            오늘
          </Text>
        </Pressable>
      )}
    </View>
  );
};

const DAY_CELL_MAX_WIDTH = 52;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    backgroundColor: colors.background.primary,
  },
  // 날짜 7칸이 화살표 사이 폭을 고르게 나눠 갖는다. 고정 폭(40)이면 작은 폰에서 칸이 왼쪽에
  // 몰려 빽빽하고 오른쪽만 비었다. 넓은 폰에서 칸이 과하게 커지지 않게 maxWidth로 막고 남는 폭은
  // 칸 사이로 고르게 나눈다(space-around). 360dp 폰에서도 칸이 약 44가 돼 터치 영역을 따로 넓히지 않는다.
  days: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: spacing.xs,
  },
  dayCell: {
    flex: 1,
    maxWidth: DAY_CELL_MAX_WIDTH,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    gap: 2,
  },
  dayCellSelected: {
    backgroundColor: colors.brand.strong,
  },
  dayLabel: {
    fontSize: 11,
    color: colors.text.tertiary,
  },
  dayLabelSelected: {
    color: colors.background.primary,
  },
  dateLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text.primary,
  },
  dateLabelToday: {
    color: colors.brand.strong,
  },
  dateLabelSelected: {
    color: colors.background.primary,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  dotHidden: {
    backgroundColor: "transparent",
  },
  todayChip: {
    marginLeft: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: MIN_TOUCH_TARGET,
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.brand.tint,
  },
  todayChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.brand.strong,
  },
});
