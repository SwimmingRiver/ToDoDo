import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronDown } from "lucide-react-native";
import { PERIOD_PRESETS, PERIOD_TAB_LABELS, type InsightsFilter, type ProjectOption } from "@tododo/core";
import { BottomSheet } from "../../shared/ui/bottomSheet/BottomSheet";
import { SegmentedControl } from "../../shared/ui/segmentedControl/SegmentedControl";
import { colors } from "../../theme/colors";
import { MIN_TOUCH_TARGET, radius, spacing } from "../../theme/spacing";
import { Text } from "../../shared/ui/text/Text";

interface InsightsFilterBarProps {
  filter: InsightsFilter;
  projects: ProjectOption[];
  onChange: (next: InsightsFilter) => void;
}

const ALL_PROJECTS = "__all__";
const ALL_PROJECTS_LABEL = "전체 프로젝트";

const PERIOD_OPTIONS = PERIOD_PRESETS.map((value) => ({ value, label: PERIOD_TAB_LABELS[value] }));

const projectLabel = (project: ProjectOption) => (project.isDone ? `${project.title} (완료)` : project.title);

export const InsightsFilterBar = ({ filter, projects, onChange }: InsightsFilterBarProps) => {
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  const selectedProject = projects.find((project) => project.id === filter.projectId);
  const currentLabel = selectedProject ? projectLabel(selectedProject) : ALL_PROJECTS_LABEL;

  const options = [
    { value: ALL_PROJECTS, label: ALL_PROJECTS_LABEL },
    ...projects.map((project) => ({ value: project.id, label: projectLabel(project) })),
  ];

  return (
    <View style={styles.bar}>
      <SegmentedControl
        options={PERIOD_OPTIONS}
        value={filter.period}
        onChange={(period) => onChange({ ...filter, period })}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="프로젝트"
        onPress={() => setIsSheetOpen(true)}
        style={styles.projectButton}
      >
        <Text style={styles.projectText} numberOfLines={1}>
          {currentLabel}
        </Text>
        <ChevronDown size={18} color={colors.text.tertiary} />
      </Pressable>
      <BottomSheet
        isOpen={isSheetOpen}
        onClose={() => setIsSheetOpen(false)}
        title="프로젝트"
        options={options}
        selectedValue={filter.projectId ?? ALL_PROJECTS}
        onSelect={(value) => onChange({ ...filter, projectId: value === ALL_PROJECTS ? null : value })}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { gap: spacing.md },
  projectButton: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border.tertiary,
    borderRadius: radius.lg,
  },
  projectText: { flex: 1, fontSize: 14, color: colors.text.primary },
});

export type { InsightsFilterBarProps };
