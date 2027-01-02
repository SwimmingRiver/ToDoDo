import { Pressable, StyleSheet, View } from "react-native";
import { colors } from "../../../theme/colors";
import { MIN_TOUCH_TARGET, radius } from "../../../theme/spacing";
import { Text } from "../text/Text";

/** 상자 안쪽 여백. 칸의 hitSlop이 이 여백을 채워 보이는 높이는 38pt, 누르는 높이는 44pt가 된다. */
const PADDING = 3;

interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** 각 칸의 testID는 `${testIDPrefix}-${value}`. */
  testIDPrefix?: string;
}

/**
 * 화면 안에서 보기를 바꾸는 탭(목록·캘린더·통계). 웹 shared/ui/segment와 같은 모양이다.
 * 폼에서 값을 고르는 칩(PriorityChips 등)과는 역할이 다르다.
 */
export const SegmentedControl = <T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: SegmentedControlProps<T>) => (
  <View style={styles.group} accessibilityRole="tablist">
    {options.map((option) => {
      const selected = option.value === value;
      return (
        <Pressable
          key={option.value}
          testID={testIDPrefix && `${testIDPrefix}-${option.value}`}
          onPress={() => onChange(option.value)}
          hitSlop={{ top: PADDING, bottom: PADDING }}
          accessibilityRole="tab"
          accessibilityState={{ selected }}
          style={[styles.item, selected && styles.itemSelected]}
        >
          <Text style={[styles.label, selected && styles.labelSelected]}>{option.label}</Text>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  group: {
    flexDirection: "row",
    padding: PADDING,
    borderRadius: radius.lg,
    backgroundColor: colors.border.tertiary,
  },
  item: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - PADDING * 2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  itemSelected: { backgroundColor: colors.background.primary },
  label: { fontSize: 14, fontWeight: "500", color: colors.text.secondary },
  labelSelected: { color: colors.brand.strong, fontWeight: "600" },
});
