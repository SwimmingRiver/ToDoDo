import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../../theme/colors";
import { MIN_TOUCH_TARGET, radius } from "../../../theme/spacing";

export type ListTab = "active" | "done";

const TABS: readonly { value: ListTab; label: string }[] = [
  { value: "active", label: "남은 일" },
  { value: "done", label: "완료" },
];

interface ListTabsProps {
  tab: ListTab;
  onChange: (tab: ListTab) => void;
}

/**
 * 목록 상단 `남은 일 | 완료` 전환(웹 listTabs.tsx와 같은 이름). "진행 중"이라 하지 않는
 * 이유: 할 일 상태의 진행 중(doing)과 뜻이 달라서다.
 */
export const ListTabs = ({ tab, onChange }: ListTabsProps) => (
  <View style={styles.row} accessibilityRole="tablist">
    {TABS.map(({ value, label }) => {
      const selected = tab === value;
      return (
        <Pressable
          key={value}
          testID={`list-tab-${value}`}
          onPress={() => onChange(value)}
          accessibilityRole="tab"
          accessibilityState={{ selected }}
          style={[styles.tab, selected && styles.tabSelected]}
        >
          <Text style={[styles.label, selected && styles.labelSelected]}>{label}</Text>
        </Pressable>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    padding: 3,
    borderRadius: radius.lg,
    backgroundColor: colors.border.tertiary,
  },
  tab: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 6,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  tabSelected: {
    backgroundColor: colors.background.primary,
  },
  label: {
    fontSize: 14,
    fontWeight: "500",
    color: colors.text.secondary,
  },
  labelSelected: {
    color: colors.text.primary,
    fontWeight: "600",
  },
});
