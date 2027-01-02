import { StyleSheet, View } from "react-native";
import { colors } from "../../../theme/colors";
import { urgencyColors } from "../../../theme/urgencyColors";
import { Text } from "../text/Text";

interface DueBadgeProps {
  /** 배지 문구(getDueLabel 결과, 예: "3시간 남음", "D-1 · 14:30"). */
  label: string;
  /** getUrgency 결과 중 배지를 보여주는 두 단계. "danger"는 마감 당일(D-day)도 포함한다. */
  urgency: "danger" | "soon";
  testID?: string;
}

const BADGE_COLORS = {
  danger: { backgroundColor: colors.danger.background, color: colors.danger.text },
  soon: { backgroundColor: urgencyColors.soon.background, color: urgencyColors.soon.text },
} as const;

/**
 * 웹 오늘 화면(todayTodoItem.styles.tsx)의 OverdueBadge/DueSoonBadge와 같은 연한 배경 +
 * 진한 글자 pill.
 */
export const DueBadge = ({ label, urgency, testID }: DueBadgeProps) => {
  const { backgroundColor, color } = BADGE_COLORS[urgency];

  return (
    <View testID={testID} style={[styles.badge, { backgroundColor }]}>
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexShrink: 0,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
  },
});
