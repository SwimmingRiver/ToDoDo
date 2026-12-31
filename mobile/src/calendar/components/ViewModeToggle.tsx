import { StyleSheet, View } from "react-native";
import { SegmentedControl } from "../../shared/ui/segmentedControl/SegmentedControl";
import { spacing } from "../../theme/spacing";

export type CalendarViewMode = "month" | "week";

const MODES: readonly { value: CalendarViewMode; label: string }[] = [
  { value: "month", label: "월간" },
  { value: "week", label: "주간" },
];

interface ViewModeToggleProps {
  mode: CalendarViewMode;
  onChange: (mode: CalendarViewMode) => void;
}

/** 캘린더 [월간|주간] 전환. */
export const ViewModeToggle = ({ mode, onChange }: ViewModeToggleProps) => (
  <View style={styles.wrapper}>
    <SegmentedControl options={MODES} value={mode} onChange={onChange} testIDPrefix="view-mode" />
  </View>
);

const styles = StyleSheet.create({
  wrapper: { marginHorizontal: spacing.lg, marginVertical: spacing.sm },
});
