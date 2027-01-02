import { Pressable, StyleSheet, View } from "react-native";
import type { TodoPriority } from "@tododo/core";
import { colors } from "../../../theme/colors";
import { spacing } from "../../../theme/spacing";
import { Text } from "../text/Text";

const CHIPS: readonly { value: TodoPriority; label: string }[] = [
  { value: "high", label: "높음" },
  { value: "medium", label: "보통" },
  { value: "low", label: "낮음" },
];

interface PriorityFilterChipsProps {
  selected: readonly TodoPriority[];
  onToggle: (priority: TodoPriority) => void;
}

/**
 * 목록 우선순위 필터 칩(다중 토글, 검색어와 AND). 웹 priorityFilterChips.tsx 대응.
 * 할 일 폼의 PriorityChips(단일 선택 세그먼트)와는 동작이 달라 따로 둔다.
 */
export const PriorityFilterChips = ({ selected, onToggle }: PriorityFilterChipsProps) => (
  <View style={styles.row}>
    {CHIPS.map(({ value, label }) => {
      const isOn = selected.includes(value);
      return (
        <Pressable
          key={value}
          testID={`priority-filter-${value}`}
          onPress={() => onToggle(value)}
          accessibilityRole="button"
          accessibilityState={{ selected: isOn }}
          accessibilityLabel={`우선순위 ${label}만 보기`}
          hitSlop={{ top: 6, bottom: 6 }}
          style={({ pressed }) => [
            styles.chip,
            isOn && styles.chipOn,
            pressed && !isOn && styles.chipPressed,
          ]}
        >
          <Text style={[styles.label, isOn && styles.labelOn]}>{label}</Text>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  chip: {
    minHeight: 32,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    backgroundColor: colors.background.primary,
  },
  chipOn: {
    backgroundColor: colors.brand.tint,
    borderColor: colors.brand.strong,
  },
  chipPressed: {
    backgroundColor: colors.background.secondary,
  },
  label: {
    fontSize: 13,
    color: colors.text.secondary,
  },
  labelOn: {
    color: colors.brand.strong,
    fontWeight: "600",
  },
});
